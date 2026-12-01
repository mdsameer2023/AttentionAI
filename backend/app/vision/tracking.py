"""Per-connection temporal metrics. Includes a transient visual-attention estimate."""
from collections import deque
import math
import numpy as np
from .geometry import gaze_direction,head_direction
from .attention import AttentionScore, LiveAttention
from .attention_classifier import AttentionClassifier, TIMING_LIMITS

OPTIONS=dict(ear_threshold=.21,gaze_horizontal=.18,gaze_vertical=.25,head_turn=22,head_tilt=20,
             **{key: limits[2] for key, limits in TIMING_LIMITS.items()})

def validate_options(data):
    if not isinstance(data,dict) or set(data)-set(OPTIONS):raise ValueError('Unknown detection options')
    limits={'ear_threshold':(.1,.4),'gaze_horizontal':(.08,.4),'gaze_vertical':(.12,.5),'head_turn':(10,40),'head_tilt':(10,40)}
    limits.update({key: bounds[:2] for key, bounds in TIMING_LIMITS.items()})
    for key,value in data.items():
        if type(value) not in (int,float) or not math.isfinite(value) or not limits[key][0]<=value<=limits[key][1]:raise ValueError(f'Invalid {key}')
    return {**OPTIONS,**data}

class BlinkTracker:
    def __init__(self):
        self.count=0;self.closed_at=None;self.armed=False;self.last_t=None
        self.times=deque();self.last_blink=None
    def update(self,state,now,wall_ms):
        if self.last_t is not None and now-self.last_t>.75:self.armed=False;self.closed_at=None
        self.last_t=now
        if state=='UNKNOWN':self.armed=False;self.closed_at=None
        elif state=='OPEN':
            if self.armed and self.closed_at is not None and .06<=now-self.closed_at<=.8:
                self.count+=1;self.times.append(now);self.last_blink=wall_ms
            self.closed_at=None;self.armed=True
        elif state=='CLOSED' and self.armed and self.closed_at is None:self.closed_at=now
        while self.times and now-self.times[0]>60:self.times.popleft()
        return dict(blink_count=self.count,blink_rate=len(self.times),last_blink_timestamp=self.last_blink,
                    eye_closure_seconds=round(now-self.closed_at,3) if self.closed_at is not None else 0)

class DetectionTracker:
    def __init__(self,options=None,*,session_started=None):
        self.options=validate_options(options or {});self.blink=BlinkTracker();self.attention=AttentionScore()
        self.classifier=AttentionClassifier(self.options)
        self.live=LiveAttention(self.options['signal_gap_seconds'], session_started)
        self.smooth={};self.eye_states=['UNKNOWN','UNKNOWN'];self.last_t=None
        self.baseline=None;self.calibration={'status':'idle','progress':0,'message':'Look straight ahead with eyes open, then calibrate.'}
        self.calibration_start=None;self.samples=[];self.last_valid=None
    def calibrate(self,now):
        if self.last_valid is None or now-self.last_valid>.75:raise ValueError('Calibration needs one clearly visible face. Improve lighting and try again.')
        self.calibration_start=now;self.samples=[];self.calibration_unstable=False;self.attention=AttentionScore()
        self.classifier.reset()
        self.live.reset_score()
        self.calibration={'status':'collecting','progress':0,'message':'Keep eyes open and hold still. Collection takes 3–12 seconds depending on FPS.'}
    def _smooth(self,key,value,alpha):
        value=float(value);self.smooth[key]=alpha*value+(1-alpha)*self.smooth.get(key,value)
        return self.smooth[key]
    def update(self,m,now,wall_ms,*,stream_gap=False,live_stale=False):
        gap=now-self.last_t if self.last_t is not None else .1
        if gap>.75:self.smooth.clear();self.eye_states=['UNKNOWN','UNKNOWN']
        self.last_t=now
        alpha=1-math.exp(-min(gap,1)/.07)
        out=dict(timestamp=wall_ms,face_detected=m.get('face_count',0)>0,face_count=m.get('face_count',0),
                 detection_status='ACTIVE' if m.get('valid') else 'UNKNOWN',message=m.get('reason','No face detected'),
                 confidence=None,confidence_note='MediaPipe uses 0.65 detection/presence/tracking thresholds; no per-frame probability is exposed.',
                 eye_state='UNKNOWN',eye_state_left='UNKNOWN',eye_state_right='UNKNOWN',ear_left=None,ear_right=None,ear_average=None,
                 gaze_direction='UNKNOWN',head_direction='UNKNOWN',yaw=None,pitch=None,roll=None,
                 landmarks=m.get('landmarks',[]) if m.get('valid') else [],face_bbox=m.get('bbox') if m.get('valid') else None)
        if not m.get('valid'):
            self.smooth.clear();self.eye_states=['UNKNOWN','UNKNOWN'];self.last_valid=None
            if self.calibration['status']=='collecting':
                self.calibration={'status':'failed','progress':0,'message':'Calibration interrupted: '+out['message']+'. Recalibrate when stable.'}
        else:
            self.last_valid=now
            ears=[self._smooth(k,m[k],alpha) for k in ('ear_left','ear_right')]
            for i,ear in enumerate(ears):
                # Personal baseline scales the configured threshold, preserving user control.
                threshold=self.options['ear_threshold']*(self.baseline[i]/.30 if self.baseline else 1)
                threshold=min(.4,max(.08,threshold))
                self.eye_states[i]='CLOSED' if ear<threshold+(.015 if self.eye_states[i]=='CLOSED' else 0) else 'OPEN'
            overall=self.eye_states[0] if self.eye_states[0]==self.eye_states[1] else 'UNKNOWN'
            out.update(ear_left=round(ears[0],4),ear_right=round(ears[1],4),ear_average=round(sum(ears)/2,4),
                       eye_state_left=self.eye_states[0],eye_state_right=self.eye_states[1],eye_state=overall)
            gaze=m.get('gaze');pose=m.get('pose')
            values=None
            if gaze and pose and all(.12<ear<.6 for ear in ears):
                values=[*ears,*gaze,pose['yaw'],pose['pitch'],pose['roll']]
            if self.calibration['status']=='collecting':self._calibrate(values,now)
            base=self.baseline or [0,0,.5,.5,0,0,0]
            # Without a neutral calibration, iris offset alone is insufficient evidence.
            if gaze and overall=='OPEN' and self.baseline and pose and abs(pose['yaw']-base[4])<30 and abs(pose['pitch']-base[5])<25:
                gx=self._smooth('gx',gaze[0],alpha)-base[2];gy=self._smooth('gy',gaze[1],alpha)-base[3]
                out['gaze_direction']=gaze_direction(gx,gy,self.options['gaze_horizontal'],self.options['gaze_vertical'])
            else:
                self.smooth.pop('gx',None);self.smooth.pop('gy',None)
            if pose:
                angles=[self._smooth(k,pose[k],alpha)-base[i+4] for i,k in enumerate(('yaw','pitch','roll'))]
                out.update({k:round(v,1) for k,v in zip(('yaw','pitch','roll'),angles)})
                out['head_direction']=head_direction(*angles,self.options['head_turn'],self.options['head_tilt']) if self.baseline else 'UNKNOWN'
            else:
                for k in ('yaw','pitch','roll'):self.smooth.pop(k,None)
                out['message']='Face detected; head pose unreliable'
        out.update(self.blink.update(out['eye_state'],now,wall_ms))
        out['calibration']={**self.calibration};out['calibrated']=self.baseline is not None
        out['attention_score']=self.attention.update(out,now)
        out.update(self.classifier.update(out,now,self.baseline,stream_gap=stream_gap))
        out.update(self.live.update(out,now,wall_ms,self.attention.previous,stream_gap=stream_gap,stale_frame=live_stale))
        return out
    def cancel_calibration(self, timed_out=False):
        if self.calibration['status']=='collecting':
            self.samples=[]
            self.calibration={'status':'failed' if timed_out else 'cancelled','progress':0,
                              'message':'Calibration timed out: insufficient arriving frames. Retry when detection resumes.' if timed_out else 'Calibration cancelled. You can retry.'}
        return {**self.calibration}

    def _calibrate(self,values,now):
        if now-self.calibration_start>12:
            reason='Unstable measurements' if self.calibration_unstable else 'Insufficient valid samples'
            self.calibration={'status':'failed','progress':0,'message':reason+' within 12 seconds. Hold still with eyes open and retry.'}
            return
        if values is None:
            self.calibration['message']='Waiting for reliable eye, gaze and head measurements.'
            return
        if self.samples and now-self.samples[-1][0]>1.25:
            self.samples=[]
        self.samples.append((now,values))
        array=np.array([v for _,v in self.samples])
        limits=np.array([.035,.035,.06,.09,3,3,3])
        if len(array)>4 and np.any(array.std(axis=0)>limits):
            self.samples=self.samples[-1:];self.calibration_unstable=True
            self.calibration.update(progress=0,message='Unstable measurements. Hold still with eyes open.')
            return
        span=now-self.samples[0][0]
        fps=(len(array)-1)/span if span>0 else 0
        # Preserve the 20-sample quality floor. Slow devices get more time;
        # fast devices provide up to 45 samples over at least three seconds.
        required=max(20,min(45,round(fps*3)))
        progress=min(span/3,len(array)/required,1)
        self.calibration.update(progress=min(99,round(progress*100)), samples=len(array), required_samples=required,
                                message=f'Hold still: {len(array)}/{required} stable samples ({fps:.1f} FPS). Up to 12 seconds.')
        if span>=3 and len(array)>=required:
            self.baseline=np.median(array,axis=0).tolist()
            self.calibration={'status':'success','progress':100,'message':'Calibration complete for this camera connection.'}
