import pytest
from app.vision.tracking import DetectionTracker, BlinkTracker
from app.vision.geometry import measurements
from test_phase2 import observation

@pytest.mark.parametrize('fps',[3,3.6,5,10,15,30])
def test_calibration_at_inference_rates(fps):
    t=DetectionTracker();t.update(observation(),0,0);t.calibrate(0)
    for i in range(1,int(12*fps)+1):
        r=t.update(observation(),i/fps,round(i/fps*1000))
        if r['calibrated']:break
    assert r['calibration']['status']=='success'
    assert 3<=i/fps<=8
    assert len(t.samples)>=20


def test_temporary_frame_drop_and_invalid_gaze():
    t=DetectionTracker();t.update(observation(),0,0);t.calibrate(0)
    for i in range(1,31):
        if i in (9,10):continue
        m={**observation(),'gaze':None} if i==12 else observation()
        r=t.update(m,i/3,round(i/3*1000))
        if r['calibrated']:break
    assert r['calibrated']


def test_sparse_data_cannot_claim_success():
    t=DetectionTracker();t.update(observation(),0,0);t.calibrate(0)
    for i in range(1,8):r=t.update(observation(),i*2,i*2000)
    assert r['calibration']['status']=='failed'
    assert 'Insufficient valid samples' in r['calibration']['message']


def test_unstable_data_reason_and_cancel_retry():
    t=DetectionTracker();t.update(observation(),0,0);t.calibrate(0)
    for i in range(1,41):
        r=t.update({**observation(),'pose':{'yaw':(-1)**i*20,'pitch':0,'roll':0}},i/3,round(i/3*1000))
    assert r['calibration']['status']=='failed' and 'Unstable' in r['calibration']['message']
    t.calibrate(41/3);assert t.cancel_calibration()['status']=='cancelled'
    t.calibrate(41/3);assert t.cancel_calibration(True)['status']=='failed'


@pytest.mark.parametrize('step',[.05,.1,1/3])
def test_observed_blink_cycles_and_prolonged_closure(step):
    b=BlinkTracker();b.update('OPEN',0,0)
    b.update('CLOSED',step,int(step*1000));r=b.update('OPEN',2*step,int(2*step*1000))
    assert r['blink_count']==(0 if step<.06 else 1)
    count=r['blink_count']
    for i in range(3,40):b.update('CLOSED',i*step,int(i*step*1000))
    assert b.update('OPEN',40*step,4000)['blink_count']==count


def test_rapid_blinks_and_missing_landmarks():
    b=BlinkTracker()
    for state,t in [('OPEN',0),('CLOSED',.1),('OPEN',.2),('CLOSED',.3),('OPEN',.4)]:r=b.update(state,t,int(t*1000))
    assert r['blink_count']==2 and r['blink_rate']==2
    assert not measurements([[.5,.5]]*100,640,480)['valid']
    points=[[.5,.5]]*478;points[1]=[-.2,.5]
    assert not measurements(points,640,480)['valid']

from test_phase2 import app, frame

def test_cancel_socket_preserves_detection_and_allows_retry(app):
    c=app.socketio.test_client(app)
    assert c.emit('monitoring:start',{},callback=True)['ok']
    assert c.emit('monitoring:frame',frame(),callback=True)['ok']
    assert c.emit('monitoring:calibrate',{},callback=True)['ok']
    assert c.emit('monitoring:calibration-cancel',{},callback=True)['calibration']['status']=='cancelled'
    assert c.emit('monitoring:calibrate',{},callback=True)['ok']
    assert c.emit('monitoring:calibration-cancel',{'timed_out':True},callback=True)['calibration']['status']=='failed'
    c.disconnect()
