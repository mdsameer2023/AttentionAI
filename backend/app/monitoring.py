"""Transient monitoring and live metrics for each socket connection."""
import base64,binascii,math,sqlite3,threading,time
from flask import request
from flask_socketio import emit
from .vision.tracking import DetectionTracker,validate_options


def register_monitoring(socket,app):
    clients={};registry_lock=threading.Lock()
    def fail(code,message,recoverable=True):
        result={'ok':False,'code':code,'message':message,'recoverable':recoverable}
        emit('monitoring:error',result);return result
    def cleanup(sid, status="interrupted"):
        with registry_lock:c=clients.pop(sid,None)
        if c:
            with c['lock']:
                c['closed']=True
                try:
                    if c['session_id']:
                        ended = c['started_wall'] + max(0, time.monotonic()-c['started_mono'])
                        app.store.finalize_monitoring(c['session_id'], ended, status, c['tracker'].live.gap_limit)
                except sqlite3.Error:
                    app.logger.exception('Could not finalize session history')
                    return False
                finally:
                    c['detector'].close()
        return True
    @socket.on('monitoring:start')
    def start(payload=None):
        payload = payload if payload is not None else {}
        save = payload.get('save_session', False) if isinstance(payload,dict) else False
        if type(save) is not bool:
            return fail('INVALID_OPTIONS','save_session must be a boolean')
        try:options=validate_options({k:v for k,v in payload.items() if k!='save_session'} if isinstance(payload,dict) else payload)
        except ValueError as e:return fail('INVALID_OPTIONS',str(e))
        cleanup(request.sid, "ended")
        detector = None
        try:
            from .vision.face_detector import FaceDetector
            detector=app.config.get('DETECTOR_FACTORY',FaceDetector)()
            started_wall, started_mono = time.time(), time.monotonic()
            started_at=int(started_wall*1000)
            session_id = app.store.start_monitoring(started_wall) if save else None
            with registry_lock:
                clients[request.sid]=dict(detector=detector,tracker=DetectionTracker(options,session_started=started_mono),lock=threading.Lock(),
                                          last=0,last_id=-1,last_capture=None,closed=False,frames=[],session_id=session_id,started_wall=started_wall,started_mono=started_mono,previous=None)
            result={'ok':True,'protocol':2,'session_started_at_ms':started_at,'session_id':session_id,'message':'Detection ready; frames are processed temporarily by the configured Python backend.'}
            emit('monitoring:ready',result);return result
        except sqlite3.Error:
            if detector is not None:
                detector.close()
            app.logger.exception('Could not save monitoring session')
            return fail('HISTORY_UNAVAILABLE','Could not start session history. Check local database access.')
        except Exception:
            app.logger.exception('Could not initialize face model')
            return fail('MODEL_UNAVAILABLE','Could not load the face model. Run backend/download_model.py and restart the backend.',False)
    @socket.on('monitoring:stop')
    def stop(payload=None):
        interrupted = isinstance(payload, dict) and payload.get('interrupted') is True
        if not cleanup(request.sid, 'interrupted' if interrupted else 'ended'):
            return fail('HISTORY_UNAVAILABLE','Could not finalize session history.')
        result={'ok':True};emit('monitoring:stopped',result);return result
    @socket.on('monitoring:ping')
    def ping(payload=None):
        result={'ok':True,'timestamp':int(time.time()*1000)};emit('monitoring:pong',result);return result
    @socket.on('monitoring:calibrate')
    def calibrate(payload=None):
        c=clients.get(request.sid)
        if not c:return fail('NOT_READY','Start the camera and detection before calibrating.')
        with c['lock']:
            try:
                c['tracker'].calibrate(time.monotonic())
                c['previous'] = None
                if c['session_id']:
                    app.store.invalidate_monitoring_score(c['session_id'])
            except ValueError as e:return fail('CALIBRATION_UNAVAILABLE',str(e))
            except sqlite3.Error:
                app.logger.exception('Could not reset saved score for recalibration')
        return {'ok':True}
    @socket.on('monitoring:calibration-cancel')
    def cancel_calibration(payload=None):
        c=clients.get(request.sid)
        if not c:return fail('NOT_READY','Detection is not ready.')
        with c['lock']:
            calibration=c['tracker'].cancel_calibration(isinstance(payload,dict) and payload.get('timed_out') is True)
        return {'ok':True,'calibration':calibration}
    def save_observation(client, result, now, gap):
        state = result['active_state']
        reason = result['attention_reason_code']
        quality = result['attention_evidence_quality']
        focused = result['focused_time_ms']
        timestamp = client['started_wall'] + max(0, now-client['started_mono'])
        previous = client['previous']
        event = None
        fresh = not gap and reason not in ('SIGNAL_GAP','STALE_SAMPLE')
        if fresh and previous:
            prior_time, prior_state, prior_focused = previous
            seconds = now-prior_time
            if state == prior_state and 0 < seconds <= client['tracker'].live.gap_limit:
                if state == 'FOCUSED':
                    seconds = min(seconds, max(0, focused-prior_focused)/1000)
                if seconds > 0:
                    event = (state.title(), seconds, reason, quality)
        snapshot = dict(
            average_score=result['estimated_attention_score'] if result['score_available'] else None,
            score_evidence_seconds=result['score_evidence_duration_ms']/1000,
            coverage=round(100*result['score_valid_coverage'], 1),
            current_focus_streak=result['current_focus_streak_ms']/1000,
            longest_streak=result['longest_focus_streak_ms']/1000,
            total_blinks=result['blink_count'],
            score_method_version=result['score_method_version'],
            classifier_version=result['classifier_version'],
        )
        app.store.record_monitoring(client['session_id'],timestamp,snapshot,event)
        client['previous'] = (now,state,focused) if fresh else None
    @socket.on('monitoring:frame')
    def frame(payload):
        c=clients.get(request.sid)
        if not c:return fail('NOT_READY','Detection is not ready. Restart detection.')
        if not c['lock'].acquire(blocking=False):return {'ok':False,'dropped':True,'code':'BUSY'}
        try:
            if c['closed']:return {'ok':False,'dropped':True,'code':'STOPPED'}
            now=time.monotonic()
            if now-c['last']<1/15:return {'ok':False,'dropped':True,'code':'RATE_LIMIT'}
            c['last']=now
            if not isinstance(payload,dict) or set(payload)-{'image','frame_id','captured_at'}:raise ValueError('Expected image, frame_id and captured_at')
            frame_id=payload.get('frame_id');captured=payload.get('captured_at');encoded=payload.get('image')
            if type(frame_id) is not int or frame_id<0:raise ValueError('frame_id must be a nonnegative integer')
            if type(captured) not in (int,float) or not math.isfinite(captured):raise ValueError('captured_at must be Unix milliseconds')
            previous_capture=c['last_capture']
            capture_age=time.time()*1000-captured
            if frame_id<=c['last_id'] or (previous_capture is not None and captured<previous_capture) or abs(capture_age)>5000:return {'ok':False,'dropped':True,'code':'STALE_FRAME'}
            c['last_id']=frame_id
            if not isinstance(encoded,str) or not 1<=len(encoded)<=260000:raise ValueError('JPEG frame must be at most 260000 base64 characters')
            raw=base64.b64decode(encoded,validate=True)
            if not raw.startswith(b'\xff\xd8'):raise ValueError('Only JPEG frames are accepted')
            import cv2,numpy as np
            image=cv2.imdecode(np.frombuffer(raw,np.uint8),cv2.IMREAD_COLOR)
            if image is None or min(image.shape[:2])<32 or max(image.shape[:2])>1280:raise ValueError('Invalid JPEG or dimensions; use 32Ã¢â‚¬â€œ1280 pixels')
            measurement=c['detector'].observe(image,now)
            capture_gap=(previous_capture is not None and
                         captured-previous_capture>1000*c['tracker'].options['signal_gap_seconds'])
            c['last_capture']=captured
            result=c['tracker'].update(measurement,now,int(time.time()*1000),stream_gap=capture_gap,live_stale=capture_age>1500)
            c['frames']=[t for t in c['frames'] if now-t<2];c['frames'].append(now)
            span=now-c['frames'][0]
            fps=(len(c['frames'])-1)/span if span>0 else 0
            result.update(frame_id=frame_id,processing_ms=round((time.monotonic()-now)*1000,1),fps=round(fps,1))
            if c['session_id']:
                try:
                    save_observation(c, result, now, capture_gap or capture_age>1500)
                except sqlite3.Error:
                    app.logger.exception('Could not checkpoint monitoring history')
                    c['previous'] = None
                    result['session_history_error'] = True
            emit('monitoring:result',result)
            return {'ok':True,'frame_id':frame_id,'processing_ms':result['processing_ms']}
        except (ValueError,binascii.Error) as e:return fail('INVALID_FRAME',str(e))
        except Exception:
            app.logger.exception('Detection failed')
            return fail('PROCESSING_FAILED','Unable to process this frame. Restart detection or try a lower frame rate.')
        finally:c['lock'].release()
    return cleanup
