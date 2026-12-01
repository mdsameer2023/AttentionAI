import pytest
from app import create_app
from app.vision.attention_engine import AttentionEngine

@pytest.fixture
def app(tmp_path):return create_app({'TESTING':True,'DATABASE':str(tmp_path/'test.sqlite')})

def m(**kw):return dict(valid=True,ear=.32,gx=.5,gy=.5,yaw=0,pitch=0,roll=0,**kw)

def test_lifecycle(app):
    c=app.test_client();assert c.get('/api/health').status_code==200
    s=c.post('/api/sessions',json={}).json;sid=s['id']
    assert c.post('/api/sessions',json={}).status_code==400
    assert c.post(f'/api/sessions/{sid}/resume').status_code==400
    assert c.post(f'/api/sessions/{sid}/pause').json['status']=='paused'
    assert c.post(f'/api/sessions/{sid}/resume').json['status']=='running'
    assert c.delete(f'/api/sessions/{sid}').status_code==400
    assert c.post(f'/api/sessions/{sid}/end').json['status']=='ended'
    assert c.delete(f'/api/sessions/{sid}').status_code==204
    assert c.get(f'/api/sessions/{sid}').status_code==404

def test_validation(app):
    c=app.test_client()
    for payload in [{'fps':100},{'fps':True},{'volume':-1},{'weights':[0,0,0,0]},{'weights':['x']},{'audio':'yes'},{'unknown':4},[]]:
        assert c.put('/api/settings',json=payload).status_code==400
    assert c.put('/api/settings',json={'fps':12}).json['fps']==12
    assert c.post('/api/sessions',json={},headers={'Origin':'https://evil.example'}).status_code==403
    assert c.get('/api/analytics/summary?start=nonsense').status_code==400

def test_weighted_analytics_and_csv(app):
    c=app.test_client();s=c.post('/api/sessions',json={}).json;sid=s['id'];t=s['started']
    app.store.record(sid,dict(state='Focused',score=80,alert=False,streak=0),t+.5)
    app.store.record(sid,dict(state='Unknown',score=None,alert=False,streak=0),t+1)
    app.store.record(sid,dict(state='Distracted',score=20,alert=True,streak=0),t+1.5)
    row=app.store.get(sid)
    assert row['average_score']==50
    assert row['coverage']==pytest.approx(66.7)
    assert row['distractions']==1 and row['alerts']==1
    assert c.get('/api/analytics/summary').json['average_score']==50
    csv=c.get(f'/api/reports/{sid}/csv')
    assert csv.status_code==200 and b'timestamp_utc,duration_seconds' in csv.data
    assert b'Focused,80' in csv.data

def test_transport_gap_is_unknown(app):
    s=app.store.create();app.store.record(s['id'],dict(state='Focused',score=90),s['started']+10)
    row=app.store.get(s['id']);assert row['durations']['Unknown']==pytest.approx(9.9)
    assert row['coverage']==1

def test_unknown_clears_temporal_history():
    e=AttentionEngine();r=e.update(None,0)
    assert r['state']=='Unknown' and r['score'] is None
    e.update({**m(),'ear':.05},.1)
    e.update(None,.2)
    assert e.update(m(),.3)['state']=='Focused'

def test_drowsiness_and_cooldown():
    e=AttentionEngine({'drowsy_seconds':1.5,'cooldown':5})
    for i in range(21):r=e.update({**m(),'ear':.05},i/10)
    assert r['state']=='Drowsy' and e.blink_count==0
    assert not r['alert']
    for i in range(21,27):e.update(m(),i/10)
    assert e.blink_count==0

def test_single_blink():
    e=AttentionEngine();e.update(m(),0)
    for i in range(1,4):e.update({**m(),'ear':.05},i/10)
    for i in range(4,8):e.update(m(),i/10)
    assert e.blink_count==1

def test_gaze_head_thresholds_and_scoring():
    for changes,reason in [({'gx':.9},'Looking away'),({'yaw':40},'Head turned')]:
        e=AttentionEngine({'distraction_seconds':1})
        assert e.update({**m(),**changes},0)['state']=='Focused'
        for i in range(1,13):r=e.update({**m(),**changes},i/10)
        assert r['state']=='Distracted' and r['reason']==reason
        assert 0<=r['score']<=100

def test_calibration():
    e=AttentionEngine();e.calibrate()
    for i in range(30):r=e.update(m(),i/10)
    assert r['calibrated'] and e.baseline[0]==pytest.approx(.32)

def test_socket_validation_and_disconnect(app):
    client=app.socketio.test_client(app)
    response=client.emit('monitoring_frame',{'image':'not-base64'},callback=True)
    assert 'error' in response
    client.disconnect()

def test_real_model_blank_frame_pipeline(app):
    """Real model integration on a blank image; not human webcam validation."""
    import base64,cv2,numpy as np
    from app.vision.face_detector import MODEL
    if not MODEL.exists():pytest.skip('Download the official model first')
    c=app.test_client();sid=c.post('/api/sessions',json={}).json['id']
    socket=app.socketio.test_client(app)
    assert socket.emit('calibrate',{},callback=True)=={'ok':True}
    ok,encoded=cv2.imencode('.jpg',np.zeros((480,640,3),dtype=np.uint8))
    assert ok
    response=socket.emit('monitoring_frame',{'image':base64.b64encode(encoded).decode(),'session_id':sid},callback=True)
    assert response=={'ok':True}
    events=socket.get_received()
    detection=next(e['args'][0] for e in events if e['name']=='detection_result')
    assert detection['state']=='Unknown' and detection['score'] is None
    assert any(e['name']=='session_metrics' for e in events)
    rows=c.get(f'/api/sessions/{sid}').json['samples']
    assert rows and all('landmarks' not in row for row in rows)
    assert 'samples' not in c.get(f'/api/sessions/{sid}?metrics=1').json
    socket.disconnect()
    assert c.get(f'/api/sessions/{sid}').json['status']=='paused'
