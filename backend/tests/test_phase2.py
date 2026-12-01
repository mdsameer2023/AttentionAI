import base64,time
from types import SimpleNamespace
import cv2
import numpy as np
import pytest
from app import create_app
from app.vision.geometry import eye_aspect_ratio,measurements,estimate_pose,FACE_MODEL,gaze_direction,head_direction
from app.vision.tracking import BlinkTracker,DetectionTracker,validate_options


def observation(**changes):
    return dict(valid=True,face_count=1,reason='Face detected',ear_left=.3,ear_right=.31,
                gaze=[.5,.5],pose={'yaw':0.,'pitch':0.,'roll':0.},landmarks=[],bbox=[.2,.1,.8,.9],**changes)

def test_ear_geometry_and_invalid_points():
    eye=np.array([[0,0],[2,-2],[8,-2],[10,0],[8,2],[2,2]])
    assert eye_aspect_ratio(eye)==pytest.approx(.4)
    assert eye_aspect_ratio(eye*3)==pytest.approx(.4)
    assert eye_aspect_ratio(np.zeros((6,2))) is None
    assert eye_aspect_ratio([[float('nan'),0]]*6) is None
    assert not measurements([],640,480)['valid']

@pytest.mark.parametrize('angles',[(0,0,0),(5,20,-8),(-15,-25,12)])
def test_pose_recovers_projected_rotation(angles):
    pitch,yaw,roll=np.radians(angles)
    rx=np.array([[1,0,0],[0,np.cos(pitch),-np.sin(pitch)],[0,np.sin(pitch),np.cos(pitch)]])
    ry=np.array([[np.cos(yaw),0,np.sin(yaw)],[0,1,0],[-np.sin(yaw),0,np.cos(yaw)]])
    rz=np.array([[np.cos(roll),-np.sin(roll),0],[np.sin(roll),np.cos(roll),0],[0,0,1]])
    rvec,_=cv2.Rodrigues(rz@ry@rx)
    camera=np.array([[640,0,320],[0,640,240],[0,0,1]],float)
    points,_=cv2.projectPoints(FACE_MODEL,rvec,np.array([0.,0.,1500.]),camera,np.zeros(4))
    pose=estimate_pose(points[:,0],640,480)
    assert pose is not None
    assert [pose['pitch'],pose['yaw'],pose['roll']]==pytest.approx(angles,abs=.1)
    assert estimate_pose(np.zeros((6,2)),640,480) is None

def test_blinks_require_observed_open_closed_open():
    b=BlinkTracker()
    for state,t in [('CLOSED',0),('OPEN',.2)]:b.update(state,t,int(t*1000))
    assert b.count==0
    for state,t in [('CLOSED',.3),('CLOSED',.4),('OPEN',.5)]:r=b.update(state,t,int(t*1000))
    assert r['blink_count']==1 and r['last_blink_timestamp']==500
    for t in np.arange(.6,3,.1):b.update('CLOSED',t,int(t*1000))
    assert b.update('OPEN',3,3000)['blink_count']==1
    b.update('CLOSED',3.1,3100);b.update('UNKNOWN',3.2,3200)
    assert b.update('OPEN',3.3,3300)['blink_count']==1
    assert b.update('OPEN',64,64000)['blink_rate']==0

def test_gap_does_not_create_blink():
    b=BlinkTracker();b.update('OPEN',0,0);b.update('CLOSED',.1,100)
    assert b.update('OPEN',1,1000)['blink_count']==0

@pytest.mark.parametrize('x,y,expected',[(0,0,'CENTER'),(-.3,0,'LEFT'),(.3,0,'RIGHT'),(0,-.4,'UP'),(0,.4,'DOWN'),(None,0,'UNKNOWN')])
def test_gaze_directions(x,y,expected):assert gaze_direction(x,y)==expected

def test_head_directions():
    assert head_direction(0,0,0)=='FORWARD'
    assert head_direction(30,0,0)=='LEFT'
    assert head_direction(-30,0,0)=='RIGHT'
    assert head_direction(0,30,0)=='DOWN'
    assert head_direction(0,-30,0)=='UP'
    assert head_direction(0,0,30)=='TILTED'
    assert head_direction(None,0,0)=='UNKNOWN'

def test_calibration_and_unknown_signals():
    tracker=DetectionTracker();r=tracker.update(observation(),0,0)
    assert r['gaze_direction']=='UNKNOWN' and 'score' not in r
    tracker.calibrate(0)
    for i in range(1,33):r=tracker.update(observation(),i/10,i*100)
    assert r['calibration']['status']=='success'
    assert r['gaze_direction']=='CENTER'
    r=tracker.update(dict(valid=False,face_count=2,reason='Multiple faces detected'),3.3,3300)
    assert r['eye_state']=='UNKNOWN' and r['ear_average'] is None and r['landmarks']==[]
    assert r['face_count']==2 and r['head_direction']=='UNKNOWN'

def test_calibration_failures():
    t=DetectionTracker()
    with pytest.raises(ValueError):t.calibrate(0)
    t.update(observation(),0,0);t.calibrate(0)
    assert t.update(dict(valid=False,face_count=0,reason='No face detected'),.1,100)['calibration']['status']=='failed'
    t.update(observation(),1,1000);t.calibrate(1)
    r=t.update({**observation(),'gaze':None},14,14000)
    assert r['calibration']['status']=='failed'
    with pytest.raises(ValueError):validate_options({'head_turn':float('nan')})

def test_unstable_calibration_does_not_succeed():
    t=DetectionTracker();t.update(observation(),0,0);t.calibrate(0)
    for i in range(1,125):
        r=t.update({**observation(),'pose':{'yaw':(-1)**i*15,'pitch':0,'roll':0}},i/10,i*100)
    assert not r['calibrated'] and r['calibration']['status']=='failed'

class Detector:
    instances=[]
    def __init__(self):self.closed=False;self.instances.append(self)
    def close(self):self.closed=True
    def observe(self,frame,now):return observation()

@pytest.fixture
def app(tmp_path):return create_app({'TESTING':True,'DATABASE':str(tmp_path/'p2.sqlite'),'DETECTOR_FACTORY':Detector})

def frame(frame_id=1):
    ok,encoded=cv2.imencode('.jpg',np.zeros((48,64,3),dtype=np.uint8));assert ok
    return dict(image=base64.b64encode(encoded).decode(),frame_id=frame_id,captured_at=int(time.time()*1000))

def test_socket_protocol_and_isolation(app):
    a=app.socketio.test_client(app);b=app.socketio.test_client(app)
    assert a.emit('monitoring:frame',frame(),callback=True)['code']=='NOT_READY'
    for c in (a,b):assert c.emit('monitoring:start',{},callback=True)['ok']
    assert a.emit('monitoring:ping',{},callback=True)['timestamp']>0
    assert a.emit('monitoring:frame',frame(),callback=True)['ok']
    events=a.get_received();r=next(e['args'][0] for e in events if e['name']=='monitoring:result')
    required={'timestamp','face_detected','face_count','eye_state','ear_left','ear_right','ear_average','blink_count','blink_rate','gaze_direction','head_direction','yaw','pitch','roll','fps'}
    assert required<=r.keys() and 'score' not in r and 'state' not in r
    assert not any(e['name']=='monitoring:result' for e in b.get_received())
    assert app.store.list()==[]
    assert a.emit('monitoring:calibrate',{},callback=True)['ok']
    assert a.emit('monitoring:stop',{},callback=True)['ok']
    assert Detector.instances[-2].closed and not Detector.instances[-1].closed
    a.disconnect();b.disconnect();assert Detector.instances[-1].closed

@pytest.mark.parametrize('payload',[None,{},dict(image='x',frame_id=1,captured_at=0),dict(image='x'*260001,frame_id=1,captured_at=0),dict(image='invalid',frame_id=True,captured_at=0)])
def test_invalid_socket_payloads(app,payload):
    c=app.socketio.test_client(app);c.emit('monitoring:start',{},callback=True)
    if isinstance(payload,dict) and 'captured_at' in payload:payload['captured_at']=int(time.time()*1000)
    assert c.emit('monitoring:frame',payload,callback=True)['code']=='INVALID_FRAME'
    c.disconnect()

def test_stale_frame(app):
    c=app.socketio.test_client(app);c.emit('monitoring:start',{},callback=True)
    p=frame();p['captured_at']-=10000
    assert c.emit('monitoring:frame',p,callback=True)['code']=='STALE_FRAME'
    c.disconnect()

def test_model_start_failure(app):
    def unavailable():raise RuntimeError('missing')
    app.config['DETECTOR_FACTORY']=unavailable
    c=app.socketio.test_client(app)
    assert c.emit('monitoring:start',{},callback=True)['code']=='MODEL_UNAVAILABLE'
    c.disconnect()

def test_real_model_phase2_blank_frame(tmp_path):
    from app.vision.face_detector import MODEL
    if not MODEL.exists():pytest.skip('Download official model first')
    app=create_app({'TESTING':True,'DATABASE':str(tmp_path/'model.sqlite')})
    c=app.socketio.test_client(app)
    assert c.emit('monitoring:start',{},callback=True)['ok']
    assert c.emit('monitoring:frame',frame(),callback=True)['ok']
    r=next(e['args'][0] for e in c.get_received() if e['name']=='monitoring:result')
    assert r['face_count']==0 and r['eye_state']=='UNKNOWN' and r['gaze_direction']=='UNKNOWN'
    c.disconnect()


def test_calibration_accepts_personal_ear_below_default_threshold():
    t=DetectionTracker();m={**observation(),'ear_left':.18,'ear_right':.19}
    t.update(m,0,0);t.calibrate(0)
    for i in range(1,35):r=t.update(m,i/10,i*100)
    assert r['calibrated'] and r['eye_state']=='OPEN'
    assert r['gaze_direction']=='CENTER' and r['head_direction']=='FORWARD'
