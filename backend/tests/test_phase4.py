import math

import pytest

from app.vision.attention import LiveAttention
from test_phase2 import app, frame
from test_phase3 import feed, tracker


def classification(state='FOCUSED', *, quality='SUFFICIENT', reason='STABLE_NEUTRAL',
                   calibrated=True, calibration='success'):
    return dict(
        attention_state=state, attention_evidence_quality=quality, attention_reason_code=reason,
        calibrated=calibrated, calibration_required=not calibrated, calibration={'status': calibration},
    )


def measure(live, t, result=None, value=100, gap=False):
    return live.update(result or classification(), t, round(1000*t), value, stream_gap=gap)


@pytest.mark.parametrize('fps', [3, 3.6, 5, 7.7, 10, 15, 30])
def test_live_score_and_focus_use_time_at_variable_fps(fps):
    live = LiveAttention(.75, started=0)
    first = measure(live, 0)
    assert first['estimated_attention_score'] is None and not first['score_available']
    assert first['streak_active'] and first['current_focus_streak_ms'] == 0
    for i in range(1, math.ceil(3*fps) + 1):
        now = i/fps
        result = measure(live, now, value=65)
        if now < 2:
            assert not result['score_available']
    assert result['score_available'] and 65 <= result['estimated_attention_score'] < 100
    assert result['focused_time_ms'] == result['current_focus_streak_ms'] == round(now*1000)
    assert result['longest_focus_streak_ms'] == result['session_elapsed_ms']
    assert result['score_valid_coverage'] == 1
    assert result['score_evidence_duration_ms'] == round(now*1000)


def test_unknown_gaps_and_recalibration_exclude_intervals_and_retain_totals():
    live = LiveAttention(.75, started=0)
    for i in range(5):
        result = measure(live, i*.5)
    assert result['estimated_attention_score'] == 100
    unknown = classification('UNKNOWN', quality='LIMITED', reason='GATHERING_EVIDENCE')
    result = measure(live, 2.5, unknown)
    assert result['current_focus_streak_ms'] == 0 and not result['streak_active']
    assert result['focused_time_ms'] == result['longest_focus_streak_ms'] == 2000
    assert result['score_valid_coverage'] == .8 and not result['score_available']
    result = measure(live, 5.5, gap=True)
    assert result['active_state'] == 'UNKNOWN' and not result['score_available']
    assert result['score_valid_coverage'] == pytest.approx(2/5.5, abs=.0001)
    result = measure(live, 6, value=100)
    assert result['current_focus_streak_ms'] == 0 and not result['score_available']
    live.reset_score()
    result = measure(live, 6.5, classification('UNKNOWN', calibrated=False, calibration='collecting'))
    assert result['focused_time_ms'] == 2000 and result['session_elapsed_ms'] == 6500
    assert result['score_evidence_duration_ms'] == 0 and result['score_last_updated_ms'] is None


@pytest.mark.parametrize(('result', 'expected'), [
    (classification('DISTRACTED', reason='SUSTAINED_HEAD'), True),
    (classification('DROWSY', reason='SUSTAINED_CLOSURE'), True),
    (classification('DISTRACTED', quality='LIMITED', reason='RECOVERY_PENDING'), False),
    (classification('UNKNOWN', quality='SUFFICIENT', reason='SUSTAINED_CLOSURE'), False),
    (classification('DISTRACTED', reason='SUSTAINED_HEAD', calibrated=False), False),
])
def test_alert_eligibility_requires_current_confirmed_classification(result, expected):
    live = LiveAttention(.75)
    assert measure(live, 1, result)['alert_eligible'] is expected
    assert not measure(live, 1.5, result, gap=True)['alert_eligible']


def test_tracker_keeps_legacy_score_and_brief_blink_grace():
    t = tracker()
    raw = feed(t, 10, 0, 1.4)[-1]
    assert raw['attention_score'] == 100
    assert raw['estimated_attention_score'] is None
    blink = feed(t, 10, 1.5, .1, ear_left=.10, ear_right=.10)[-1]
    assert blink['attention_reason_code'] == 'BRIEF_CLOSURE'
    assert blink['streak_active'] and blink['current_focus_streak_ms'] > raw['current_focus_streak_ms']
    closure = feed(t, 10, 1.7, 2, ear_left=.10, ear_right=.10, gaze=None)
    result = closure[-1]
    assert result['attention_state'] == 'DROWSY' and result['alert_eligible']
    assert not result['streak_active']
    assert result['longest_focus_streak_ms'] == max(r['current_focus_streak_ms'] for r in closure)
    assert result['longest_focus_streak_ms'] >= blink['current_focus_streak_ms']
    assert result['classifier_version'] == 'phase3-v1'


def test_invalid_scores_and_out_of_order_observations_do_not_accumulate():
    live = LiveAttention(.75)
    for i in range(7):
        result = measure(live, i*.5, value=float('nan'))
    assert not result['score_available'] and result['score_evidence_duration_ms'] == 0
    stale = measure(live, 2.75)
    assert stale['focused_time_ms'] == result['focused_time_ms']
    assert not stale['streak_active'] and not stale['alert_eligible']
    assert measure(live, 3.75)['current_focus_streak_ms'] == 0


@pytest.mark.parametrize(('value','expected'), [(-10,0),(120,100)])
def test_live_output_is_bounded(value, expected):
    live = LiveAttention(.75)
    for i in range(6):
        result = measure(live, i*.5,value=value)
    assert result['estimated_attention_score'] == expected


def test_socket_result_keeps_legacy_fields_and_sessions_are_independent(app, monkeypatch):
    import app.monitoring as monitoring
    from types import SimpleNamespace
    clock = SimpleNamespace(now=10)
    monkeypatch.setattr(monitoring, 'time', SimpleNamespace(
        monotonic=lambda:clock.now, time=lambda:1700000000+clock.now,
    ))
    def send(client, id, age=0):
        clock.now += .1
        payload = frame(id)
        payload['captured_at'] = round((1700000000+clock.now-age)*1000)
        ack = client.emit('monitoring:frame', payload, callback=True)
        events = client.get_received()
        result = next((e['args'][0] for e in events if e['name']=='monitoring:result'),None)
        return ack, result
    a,b = [app.socketio.test_client(app) for _ in range(2)]
    for client in (a,b):
        ready = client.emit('monitoring:start',{},callback=True)
        assert ready['protocol'] == 2 and ready['session_started_at_ms'] > 0
    ack, first = send(a,0)
    assert ack['ok'] and first['attention_score'] is None
    assert first['score_method_version'] == 'phase4-v1'
    assert first['attention_reason_code'] == 'CALIBRATION_REQUIRED'
    assert a.emit('monitoring:calibrate',{},callback=True)['ok']
    for i in range(1,65):
        ack, last = send(a,i)
        assert ack['ok']
    assert last['score_available'] and last['streak_active']
    assert send(a,60)[0]['code'] == 'STALE_FRAME'
    assert send(a,65,age=10)[0]['code'] == 'STALE_FRAME'
    clock.now += 2
    delayed_ack, delayed = send(a,65,age=1.7)
    assert delayed_ack['ok'] and not delayed['score_available'] and not delayed['alert_eligible']
    assert delayed['active_state'] == 'UNKNOWN'
    _, independent = send(b,0)
    assert independent['longest_focus_streak_ms'] == independent['focused_time_ms'] == 0
    assert not independent['score_available']
    assert a.emit('monitoring:stop',{},callback=True)['ok']
    assert send(a,66)[0]['code'] == 'NOT_READY'
    a.disconnect()
    c = app.socketio.test_client(app)
    assert c.emit('monitoring:start',{},callback=True)['ok']
    _, restarted = send(c,0)
    assert restarted['session_elapsed_ms'] == 100 and restarted['focused_time_ms'] == 0
    b.disconnect()
    c.disconnect()

def test_score_reason_codes_follow_actual_availability():
    live = LiveAttention(.75)
    assert measure(live, 0, classification('UNKNOWN', calibrated=False))['score_unavailable_reason'] == 'CALIBRATION_REQUIRED'
    assert measure(live, .5, classification('UNKNOWN', quality='INSUFFICIENT', reason='NO_FACE'))['score_unavailable_reason'] == 'NO_FACE'
    assert measure(live, 1, classification('UNKNOWN', quality='LIMITED', reason='GATHERING_EVIDENCE'))['score_unavailable_reason'] == 'UNKNOWN_CLASSIFICATION'
    assert measure(live, 1.5)['score_unavailable_reason'] == 'INSUFFICIENT_VALID_DURATION'
    for i in range(4, 9):
        result = measure(live, i*.5)
    assert result['score_unavailable_reason'] == 'SCORE_READY'
    assert measure(live, 5, gap=True)['score_unavailable_reason'] == 'SIGNAL_GAP'
    assert live.update(classification(), 5.5, 5500, 100, stale_frame=True)['score_unavailable_reason'] == 'STALE_FRAME'
