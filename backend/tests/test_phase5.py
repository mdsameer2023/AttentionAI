import csv
import io
import sqlite3

from app import safe_csv_cell
from app.store import Store
from test_phase2 import app, frame


def test_migrate_legacy_and_recover_interrupted(tmp_path):
    db = tmp_path / 'legacy.sqlite'
    with sqlite3.connect(db) as conn:
        conn.executescript("""
            CREATE TABLE sessions(id TEXT PRIMARY KEY,started REAL,ended REAL,status TEXT,last_tick REAL);
            INSERT INTO sessions VALUES('legacy',10,20,'ended',NULL);
        """)
    store = Store(db)
    sid = store.start_monitoring(30)
    store.record_monitoring(sid, 31, dict(average_score=None), ('Unknown', .5, 'NO_FACE','INSUFFICIENT'))
    store.record_monitoring(sid, 31, {}, ('Unknown', .5, 'NO_FACE','INSUFFICIENT'))
    store = Store(db)
    assert store.get('legacy')['status'] == 'ended'
    recovered = store.get(sid)
    assert recovered['status'] == 'interrupted' and recovered['ended'] == 31
    assert recovered['durations']['Unknown'] == recovered['unobserved_time'] == .5
    assert len(store.samples(sid)) == 1


def test_history_filters_reports_and_deletion(app):
    store = app.store
    first = store.start_monitoring(100)
    second = store.start_monitoring(200)
    store.record_monitoring(first, 103, dict(average_score=75, coverage=80, score_evidence_seconds=2, longest_streak=2),
                            ('Focused',2,'STABLE_NEUTRAL','SUFFICIENT'))
    store.record_monitoring(second, 203, dict(average_score=None), ('Unknown',2,'EYES_UNCERTAIN','INSUFFICIENT'))
    store.finalize_monitoring(first,103,'ended',.75)
    store.finalize_monitoring(first,200,'interrupted',.75)
    store.finalize_monitoring(second,203,'interrupted',.75)
    client = app.test_client()
    assert client.get('/api/sessions?limit=0').status_code == 400
    page = client.get('/api/sessions?limit=1&sort=oldest').json
    assert page['has_more'] and page['items'][0]['id'] == first
    assert client.get('/api/sessions?limit=1&offset=1&sort=oldest').json['items'][0]['id'] == second
    date_range = 'start=1970-01-01T05%3A31%3A40%2B05%3A30&end=1970-01-01T00%3A03%3A20Z'
    assert [row['id'] for row in client.get('/api/sessions?'+date_range).json] == [first]
    assert client.get('/api/analytics/summary').json['average_score'] == 75
    assert client.get('/api/analytics/summary').json['scored_sessions'] == 1
    assert client.get('/api/sessions/'+first+'/events').json[0]['started'] == 101
    csv_response = client.get('/api/export/sessions.csv?'+date_range)
    exported = list(csv.DictReader(io.StringIO(csv_response.get_data(as_text=True))))
    assert csv_response.content_type == 'text/csv; charset=utf-8'
    assert [row['session_id'] for row in exported] == [first]
    assert exported[0]['estimated_score_0_100'] == '75'
    assert client.get('/api/sessions',headers={'Origin':'https://elsewhere.example'}).status_code == 403
    assert client.delete('/api/sessions/'+second).status_code == 204
    assert client.delete('/api/sessions').status_code == 204
    assert client.get('/api/sessions').json == []


def test_csv_formula_triggers_include_leading_whitespace():
    for value in ('=1+2','\t +3','\r\n-4',' @SUM(A1)','\u00a0=4'):
        assert safe_csv_cell(value) == "'" + value
    assert safe_csv_cell(-4) == -4
    assert safe_csv_cell('quotes " and commas,') == 'quotes " and commas,'


def test_monitoring_socket_stop_and_disconnect_isolate_sessions(app):
    a,b = [app.socketio.test_client(app) for _ in range(2)]
    first = a.emit('monitoring:start',{'save_session':True},callback=True)['session_id']
    second = b.emit('monitoring:start',{'save_session':True},callback=True)['session_id']
    assert first != second
    assert a.emit('monitoring:frame',frame(),callback=True)['ok']
    assert a.emit('monitoring:stop',{},callback=True)['ok']
    a.emit('monitoring:stop',{},callback=True)
    b.disconnect()
    assert app.store.get(first)['status'] == 'ended'
    assert app.store.get(first)['average_score'] is None
    assert app.store.get(second)['status'] == 'interrupted'
    a.disconnect()


def test_retention_requires_opt_in_and_preserves_active_sessions(app):
    import time

    store = app.store
    client = app.test_client()
    now = time.time()
    old = store.start_monitoring(now - 3*86400)
    store.finalize_monitoring(old,now-3*86400+1,'ended',.75)
    active = store.start_monitoring(now - 2*86400)
    assert client.put('/api/settings',json={'retention_days':1}).status_code == 200
    assert store.get(old)['status'] == 'ended'
    assert client.put('/api/settings',json={'retention_enabled':True}).status_code == 200
    assert client.get('/api/sessions/'+old).status_code == 404
    assert store.get(active)['status'] == 'running'
