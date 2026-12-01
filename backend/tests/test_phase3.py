import pytest

from app.vision.tracking import DetectionTracker, validate_options
from test_phase2 import app, frame, observation


BASELINE = [.30, .31, .5, .5, 0, 0, 0]


def tracker():
    t = DetectionTracker()
    t.baseline = BASELINE.copy()
    t.calibration.update(status='success', progress=100)
    return t


def feed(t, fps, start, seconds, **measurements):
    m = {**observation(), **measurements}
    return [
        t.update(m, start + i / fps, round(1000 * (start + i / fps)))
        for i in range(round(seconds * fps) + 1)
    ]


@pytest.mark.parametrize('fps', [3, 3.6, 5, 7.7, 10, 15, 30])
def test_classification_at_observed_and_fast_sampling_rates(fps):
    t = tracker()
    neutral = feed(t, fps, 0, 1.2)
    assert neutral[0]['attention_state'] == 'UNKNOWN'
    assert neutral[-1]['attention_state'] == 'FOCUSED'
    away = feed(t, fps, 1.2 + 1 / fps, 2.5, pose={'yaw':35,'pitch':0,'roll':0})
    assert away[0]['attention_state'] != 'DISTRACTED'
    assert away[-1]['attention_state'] == 'DISTRACTED'
    assert not away[-1]['attention_evidence']['gaze_valid']
    closed = feed(t, fps, 1.2 + 1 / fps + round(2.5 * fps) / fps + 1 / fps, 2,
                  ear_left=.10, ear_right=.10, gaze=None)
    assert closed[0]['attention_state'] != 'DROWSY'
    assert closed[-1]['attention_state'] == 'DROWSY'
    assert closed[-1]['attention_evidence']['eye_closure_ms'] >= 1500


@pytest.mark.parametrize('fps', [3, 3.6, 5, 7.7, 10, 15, 30])
def test_completed_calibration_starts_fresh_focus_dwell(fps):
    t = DetectionTracker()
    feed(t, fps, 0, 0)
    t.calibrate(0)
    results = feed(t, fps, 1 / fps, 10)
    assert (results[0]['attention_state'], results[0]['attention_evidence_quality']) == (
        'UNKNOWN', 'INSUFFICIENT',
    )
    first_calibrated = next(r for r in results if r['calibration']['status'] == 'success')
    assert not first_calibrated['calibration_required']
    assert (first_calibrated['attention_state'], first_calibrated['attention_evidence_quality']) == (
        'UNKNOWN', 'LIMITED',
    )
    first_focused = next(r for r in results if r['attention_state'] == 'FOCUSED')
    assert first_focused['attention_evidence_quality'] == 'SUFFICIENT'
    assert first_focused['attention_reason_code'] == 'STABLE_NEUTRAL'
    assert first_focused['attention_evidence']['consecutive_samples'] >= 3
    assert first_focused['attention_evidence']['evidence_duration_ms'] >= 800
    assert results[-1]['attention_state'] == 'FOCUSED'
    assert results[-1]['state_duration_ms'] > 0


def test_brief_blink_and_brief_gaze_do_not_trigger_warning():
    t = tracker()
    assert feed(t, 10, 0, 1)[-1]['attention_state'] == 'FOCUSED'
    r = feed(t, 10, 1.1, .1, ear_left=.10, ear_right=.10)[-1]
    assert r['attention_state'] == 'FOCUSED'
    assert r['attention_reason_code'] == 'BRIEF_CLOSURE'
    assert feed(t, 10, 1.3, .1, gaze=[.8,.5])[-1]['attention_state'] == 'FOCUSED'
    assert feed(t, 10, 1.5, 2.5, gaze=[.8,.5])[-1]['attention_reason_code'] == 'SUSTAINED_GAZE'
    assert feed(t, 10, 4.1, .2)[-1]['attention_state'] == 'DISTRACTED'
    assert feed(t, 10, 4.4, .8)[-1]['attention_state'] == 'FOCUSED'


@pytest.mark.parametrize('updates,code', [
    ({'valid':False,'face_count':0},'NO_FACE'),
    ({'valid':False,'face_count':2},'MULTIPLE_FACES'),
    ({'valid':False},'INVALID_LANDMARKS'),
    ({'ear_left':.10},'EYES_UNCERTAIN'),
    ({'gaze':None},'GAZE_UNCERTAIN'),
    ({'pose':None},'POSE_UNCERTAIN'),
])
def test_invalid_signal_clears_previous_classification(updates, code):
    t = tracker()
    assert feed(t, 10, 0, 1)[-1]['attention_state'] == 'FOCUSED'
    r = feed(t, 10, 1.2, 0, **updates)[0]
    assert (r['attention_state'],r['attention_reason_code'],r['state_duration_ms']) == ('UNKNOWN',code,0)


def test_alternating_signals_do_not_accumulate_dwell():
    t = tracker()
    for i in range(50):
        r = feed(t, 10, i/10, 0, gaze=[.85,.5] if i % 2 else [.5,.5])[0]
        assert r['attention_state'] == 'UNKNOWN'


def test_gap_staleness_and_recalibration_reset_state():
    t = tracker()
    assert feed(t, 10, 0, 1)[-1]['attention_state'] == 'FOCUSED'
    assert t.classifier.update(t.update(observation(), 1.1, 1100), 1.0, t.baseline)['attention_reason_code'] == 'STALE_SAMPLE'
    assert feed(t, 10, 5, 0, ear_left=.1, ear_right=.1)[0]['attention_reason_code'] == 'SIGNAL_GAP'
    assert feed(t, 10, 5.1, 1)[-1]['attention_state'] == 'FOCUSED'
    t.calibrate(6.1)
    assert feed(t, 10, 6.2, 0)[0]['attention_reason_code'] == 'CALIBRATING'


def test_calibration_required_and_timing_configuration():
    t = DetectionTracker()
    r = feed(t, 10, 0, 1)[-1]
    assert r['calibration_required'] and r['attention_state'] == 'UNKNOWN'
    t.baseline = [float('nan')] + BASELINE[1:]
    assert feed(t, 10, 1.1, 0)[0]['attention_reason_code'] == 'CALIBRATION_REQUIRED'
    with pytest.raises(ValueError):
        validate_options({'closure_seconds':.2})
    t = tracker()
    t.options['focus_seconds'] = 2
    assert feed(t, 10, 0, 1)[-1]['attention_state'] == 'UNKNOWN'
    assert feed(t, 10, 1.1, 1)[-1]['attention_state'] == 'FOCUSED'


def test_socket_restart_and_reconnect_drop_classifier_baseline(app):
    def start_and_frame(client):
        assert client.emit('monitoring:start',{},callback=True)['ok']
        assert client.emit('monitoring:frame',frame(),callback=True)['ok']
        return next(event['args'][0] for event in client.get_received() if event['name']=='monitoring:result')

    a, b = [app.socketio.test_client(app) for _ in range(2)]
    for client in (a, b):
        r = start_and_frame(client)
        assert r['classifier_version'] == 'phase3-v1'
        assert r['attention_state'] == 'UNKNOWN' and r['calibration_required']
        assert 'ear_left' in r and 'attention_score' in r
    assert a.emit('monitoring:calibrate',{},callback=True)['ok']
    a.emit('monitoring:stop',{},callback=True)
    assert start_and_frame(a)['attention_reason_code'] == 'CALIBRATION_REQUIRED'
    a.disconnect()
    assert start_and_frame(app.socketio.test_client(app))['calibration_required']
