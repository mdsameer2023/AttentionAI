import os,time,json,base64,csv,io,threading,math,unicodedata
os.environ.setdefault('OPENCV_IO_MAX_IMAGE_PIXELS','1638400')
from pathlib import Path
from datetime import datetime,timezone
from flask import Flask,request,jsonify,Response
from flask_cors import CORS
from flask_socketio import SocketIO,emit
from werkzeug.exceptions import HTTPException
from .store import Store
from .vision.attention_engine import AttentionEngine,DEFAULTS


def safe_csv_cell(value):
    if isinstance(value, str):
        for character in value:
            if character.isspace() or unicodedata.category(character) in ('Cc','Cf'):
                continue
            if character in '=+-@':
                return "'" + value
            break
    return value


def create_app(test_config=None):
    app=Flask(__name__)
    app.config.update(MAX_CONTENT_LENGTH=300_000,DATABASE=os.getenv('DATABASE_PATH',str(Path(__file__).resolve().parents[1]/'data'/'attention.sqlite')))
    app.config['TRUSTED_HOSTS'] = ['localhost','127.0.0.1','[::1]']
    app.config.update(test_config or {})
    origins=[origin.strip() for origin in os.getenv('ALLOWED_ORIGINS','http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:4173').split(',') if origin.strip() and origin.strip()!='*']
    CORS(app,origins=origins)
    socket=SocketIO(app,cors_allowed_origins=origins or [None],async_mode='threading',max_http_buffer_size=300_000,async_handlers=False)
    store=Store(app.config['DATABASE']);clients={};lock=threading.RLock()
    app.store=store;app.socketio=socket
    from .monitoring import register_monitoring
    cleanup_monitoring=register_monitoring(socket,app)
    @app.before_request
    def origin_guard():
        if not request.path.startswith('/api/'):
            return
        if request.headers.get('Origin') not in [None,*origins]:
            return jsonify(error='Origin is not allowed'),403
        if request.method in ('POST','PUT','DELETE') and request.headers.get('Sec-Fetch-Site')=='cross-site':
            return jsonify(error='Cross-site changes are not allowed'),403

    @app.after_request
    def api_headers(response):
        if request.path.startswith('/api/'):
            response.headers['Cache-Control'] = 'no-store'
            response.headers['X-Content-Type-Options'] = 'nosniff'
        return response
    @app.errorhandler(Exception)
    def error(e):
        if isinstance(e,KeyError):return jsonify(error=str(e)),404
        if isinstance(e,(ValueError,TypeError)):return jsonify(error=str(e)),400
        if isinstance(e,HTTPException):return jsonify(error=e.description),e.code
        app.logger.exception('Request failed');return jsonify(error='Internal server error'),500
    @app.get('/api/health')
    def health():
        return jsonify(status='ok',inference='local-python',model_ready=(Path(__file__).resolve().parents[1]/'models'/'face_landmarker.task').exists())
    @app.route('/api/settings',methods=['GET','PUT'])
    def settings():
        data={**DEFAULTS,**store.settings()}
        if request.method=='PUT':
            incoming=request.get_json()
            if not isinstance(incoming,dict) or set(incoming)-(set(DEFAULTS)|{'retention_enabled'}):raise ValueError('Unknown settings')
            limits={'ear_threshold':(.1,.4),'drowsy_seconds':(.5,5),'distraction_seconds':(.5,15),'sensitivity':(.5,2),'cooldown':(5,120),'volume':(0,1),'fps':(1,15),'resolution':(320,1280),'retention_days':(1,365)}
            for k,v in incoming.items():
                if k in limits and (isinstance(v,bool) or not isinstance(v,(int,float)) or not limits[k][0]<=v<=limits[k][1] or not math.isfinite(v)):raise ValueError(f'Invalid {k}')
                if k in ('audio','mirror','retention_enabled') and not isinstance(v,bool):raise ValueError(f'Invalid {k}')
                if k=='weights' and (not isinstance(v,list) or len(v)!=4 or any(type(x) not in (int,float) or not 0<=x<=1 for x in v) or sum(v)<=0):raise ValueError('Provide four nonnegative weights with positive sum')
            data.update(incoming);store.save_settings(data)
            if data.get('retention_enabled') is True:
                store.prune(time.time()-data['retention_days']*86400)
            for c in clients.values():c['engine'].settings=data
        return jsonify(data)
    @app.route('/api/sessions',methods=['GET','POST','DELETE'])
    def sessions():
        if request.method=='POST':return jsonify(store.create()),201
        if request.method=='DELETE':
            store.delete_all()
            return '',204
        filters = history_filters()
        if 'limit' not in request.args and 'offset' not in request.args:
            return jsonify(store.list(**filters))
        limit = int(request.args.get('limit', 20))
        offset = int(request.args.get('offset', 0))
        if not 1 <= limit <= 100 or not 0 <= offset <= 1000000:
            raise ValueError('Invalid pagination')
        rows = store.list(**filters,limit=limit+1,offset=offset)
        return jsonify(items=rows[:limit],has_more=len(rows)>limit)
    @app.route('/api/sessions/<sid>',methods=['GET','DELETE'])
    def detail(sid):
        if request.method=='DELETE':store.delete(sid);return '',204
        return jsonify(**store.get(sid),**({} if request.args.get('metrics')=='1' else {'samples':store.samples(sid)}))
    @app.post('/api/sessions/<sid>/<action>')
    def lifecycle(sid,action):
        if action not in ('pause','resume','end'):raise KeyError('Unknown action')
        with lock:
            result=store.transition(sid,action)
            for c in clients.values():
                if c.get('session')==sid:
                    c['engine'].closed_at=c['engine'].away_at=c['engine'].focus_at=None
                    c['engine'].ears.clear();c['engine'].scores.clear();c['engine'].last_t=None
        return jsonify(result)
    def date_range():
        def parse(key):
            value = request.args.get(key)
            if not value:
                return None
            try:
                date = datetime.fromisoformat(value.replace('Z','+00:00'))
                return (date if date.tzinfo else date.replace(tzinfo=timezone.utc)).timestamp()
            except (ValueError, OverflowError, OSError):
                raise ValueError('Invalid date boundary') from None
        start, end = parse('start'), parse('end')
        if start is not None and end is not None and start >= end:
            raise ValueError('Start must be before end')
        return start,end

    def history_filters():
        start,end = date_range()
        status = request.args.get('status')
        sort = request.args.get('sort','newest')
        search = request.args.get('search','').strip()
        if status not in (None,'running','paused','ended','interrupted') or sort not in ('newest','oldest') or len(search)>100:
            raise ValueError('Invalid history filters')
        return dict(start=start,end=end,status=status,sort=sort,search=search)

    @app.get('/api/sessions/<sid>/events')
    def events(sid):
        return jsonify([dict(started=r['t']-r['dt'],ended=r['t'],duration=r['dt'],state=r['state'],
                             **({'reason_code':r.get('reason'),'evidence_quality':r.get('evidence_quality')}
                                if 'evidence_quality' in r else {})) for r in store.samples(sid)])

    @app.get('/api/analytics/<kind>')
    def analytics(kind):
        sessions=store.list(*date_range())
        if kind in ('history','trends'):
            return jsonify(sessions)
        if kind=='timeline':
            rows = []
            for session in sessions:
                sid = session['id']
                if session['source']=='monitoring':
                    rows.append(dict(session_id=sid,t=session['started'],score=session['average_score']))
                else:
                    try:
                        rows.extend(dict(session_id=sid,**r) for r in store.samples(sid))
                    except KeyError:
                        continue
            return jsonify(sorted(rows,key=lambda row:row['t']))
        if kind not in ('summary','distribution'):raise KeyError('Unknown analytics')
        durations={k:sum(s['durations'][k] for s in sessions) for k in ('Focused','Distracted','Drowsy','Unknown')}
        if kind=='distribution':
            return jsonify(durations)
        valid=sum(s['valid_observation_seconds'] for s in sessions)
        total=sum(s['duration'] for s in sessions)
        scored=[s for s in sessions if s['average_score'] is not None]
        # Retain observed-time weighting for legacy records and use scoring evidence for Phase 4.
        weighted=[(s['average_score'],s.get('score_evidence_seconds',s['valid_observation_seconds'])) for s in scored]
        weight=sum(seconds for _,seconds in weighted)
        average=sum(score*seconds for score,seconds in weighted)/weight if weight else None
        return jsonify(sessions=len(sessions),duration=total,durations=durations,average_score=average,
                       scored_sessions=len(scored),valid_observation_seconds=valid,
                       unobserved_seconds=sum(s.get('unobserved_time',0) for s in sessions),
                       coverage=100*valid/total if total else 0,
                       distractions=sum(s['distractions'] for s in sessions),drowsiness=sum(s['drowsiness'] for s in sessions),
                       longest_streak=max((s['longest_streak'] for s in sessions),default=0))

    def utc(value):
        return datetime.fromtimestamp(value,timezone.utc).isoformat() if value is not None else ''

    def csv_response(filename, columns, rows):
        out=io.StringIO(newline='')
        writer=csv.writer(out)
        writer.writerow(columns)
        writer.writerows([safe_csv_cell(value) for value in row] for row in rows)
        return Response(out.getvalue(),content_type='text/csv; charset=utf-8',
                        headers={'Content-Disposition':f'attachment; filename="{filename}"'})

    def session_csv(rows):
        states=('Focused','Distracted','Drowsy','Unknown')
        columns=['session_id','started_utc','ended_utc','status','duration_seconds','valid_seconds',
                 'unobserved_seconds','estimated_score_0_100','score_coverage_percent','longest_streak_seconds',
                 'total_blinks','score_method_version','classifier_version',*[s.lower()+'_seconds' for s in states]]
        return csv_response('attention-sessions.csv',columns,(
            [s['id'],utc(s['started']),utc(s['ended']),s['status'],s['duration'],s['valid_observation_seconds'],
             s.get('unobserved_time'),s['average_score'],s['coverage'],s['longest_streak'],s.get('total_blinks'),
             s.get('score_method_version'),s.get('classifier_version'),*[s['durations'][state] for state in states]]
            for s in rows))

    @app.get('/api/export/sessions.csv')
    def export_sessions():
        return session_csv(store.list(**history_filters()))

    @app.get('/api/export/sessions/<sid>.csv')
    def export_session(sid):
        return session_csv([store.get(sid)])

    @app.get('/api/reports/<sid>/csv')
    def report(sid):
        if store.get(sid)['source']=='monitoring':
            return csv_response('attention-events.csv',('started_utc','ended_utc','duration_seconds','state','reason_code','evidence_quality'),
                                ([utc(r['t']-r['dt']),utc(r['t']),r['dt'],r['state'],r.get('reason'),r.get('evidence_quality')]
                                 for r in store.samples(sid)))
        return csv_response('attention-legacy.csv',
                            ['timestamp_utc','duration_seconds','state','score_0_100','ear','gaze_estimate','yaw_degrees','pitch_degrees','blink_count','alert'],
                            ([utc(r['t']),r['dt'],r['state'],r.get('score'),r.get('ear'),r.get('gaze'),r.get('yaw'),r.get('pitch'),r.get('blink_count'),r.get('alert')]
                             for r in store.samples(sid)))
    @socket.on('connect')
    def connect(auth=None):
        if len(clients)>=4:return False
        clients[request.sid]=dict(engine=AttentionEngine({**DEFAULTS,**store.settings()}),detector=None,last=0,session=None)
    @socket.on('disconnect')
    def disconnect(reason=None):
        cleanup_monitoring(request.sid)
        with lock:
            c=clients.pop(request.sid,None)
            if c:
                if c['detector']:c['detector'].close()
                if c.get('session'):
                    try:store.transition(c['session'],'pause')
                    except (ValueError,KeyError):pass
    @socket.on('calibrate')
    def calibrate(payload=None):
        clients[request.sid]['engine'].calibrate();return {'ok':True}
    @socket.on('monitoring_frame')
    def frame(payload):
        import cv2,numpy as np
        c=clients.get(request.sid)
        if not c:return {'error':'Disconnected'}
        now=time.monotonic()
        if now-c['last']<1/15:return {'dropped':True}
        c['last']=now
        try:
            if not isinstance(payload,dict) or set(payload)-{'image','session_id'}:raise ValueError('Invalid frame payload')
            encoded=payload.get('image')
            if not isinstance(encoded,str) or len(encoded)>260000:raise ValueError('Frame exceeds 195 KB')
            data=base64.b64decode(encoded,validate=True)
            image=cv2.imdecode(np.frombuffer(data,np.uint8),cv2.IMREAD_COLOR)
            if image is None or image.shape[0]>1280 or image.shape[1]>1280:raise ValueError('Invalid image or dimensions')
            sid=payload.get('session_id')
            if sid is not None:
                if not isinstance(sid,str):raise ValueError('Invalid session ID')
                with store.db() as db:
                    session_row=db.execute('SELECT status FROM sessions WHERE id=? AND source=\'legacy\' ',(sid,)).fetchone()
                if not session_row or session_row['status']!='running':return {'dropped':True}
            with lock:
                if c['detector'] is None:
                    from .vision.face_detector import FaceDetector
                    c['detector']=FaceDetector()
                if sid!=c['session']:
                    baseline=c['engine'].baseline;c['engine']=AttentionEngine({**DEFAULTS,**store.settings()});c['engine'].baseline=baseline
                c['session']=sid
                measurement,landmarks=c['detector'].detect(image,now)
                result=c['engine'].update(measurement,now)
                result.update(landmarks=landmarks,t=time.time(),processing_ms=round((time.monotonic()-now)*1000),confidence='Detection thresholds passed' if measurement.get('valid') else 'Insufficient evidence')
                if sid:store.record(sid,result)
                if sid and now-c.get('metrics_at',0)>=1:
                    emit('session_metrics',store.get(sid));c['metrics_at']=now
            emit('detection_result',result)
            emit('attention_state',{'state':result['state']})
            return {'ok':True}
        except Exception as e:
            message=str(e) if isinstance(e,(ValueError,RuntimeError,KeyError)) else 'Inference failed; check backend logs'
            app.logger.warning('Monitoring: %s',e)
            emit('monitoring_error',{'error':message});return {'error':message}
    return app
