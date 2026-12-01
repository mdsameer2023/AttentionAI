import pytest
from app.vision.attention import AttentionScore


def reading(**changes):
    return dict(calibrated=True, calibration={'status':'success'}, detection_status='ACTIVE',
                face_count=1, eye_state='OPEN', gaze_direction='CENTER', yaw=0, pitch=0, roll=0, **changes)


def test_neutral_and_uncalibrated():
    s=AttentionScore()
    assert s.update({**reading(),'calibrated':False},0) is None
    for i in range(1,22): value=s.update(reading(),i*.1)
    assert value==100
    assert s.update({**reading(),'face_count':0},2.2) is None
    assert s.seconds==pytest.approx(2)


def test_blinks_and_sustained_closure():
    s=AttentionScore()
    for i in range(15):s.update(reading(),i*.1)
    closed={**reading(),'eye_state':'CLOSED','gaze_direction':'UNKNOWN'}
    assert s.update(closed,1.5)==100
    assert s.update(closed,1.7)==100
    assert s.update(reading(),1.8)==100
    for i in range(19,51):value=s.update(closed,i*.1)
    assert 0<value<60


def test_time_weighting_and_gaps():
    a,b=AttentionScore(),AttentionScore()
    away={**reading(),'gaze_direction':'LEFT'}
    for s,step in [(a,.1),(b,.25)]:
        for i in range(round(2/step)+1):s.update(away,i*step)
    assert a.area/a.seconds==pytest.approx(b.area/b.seconds)
    assert a.area/a.seconds==pytest.approx(65)
    duration=a.seconds
    assert a.update({**reading(),'gaze_direction':'UNKNOWN'},2.1) is None
    a.update(reading(),10)
    assert a.seconds==duration


def test_missing_pose_and_multiple_faces_are_unknown():
    for changes in ({'yaw':None},{'face_count':2},{'eye_state':'UNKNOWN'}, {'calibration':{'status':'collecting'}}):
        assert AttentionScore().update({**reading(),**changes},0) is None

