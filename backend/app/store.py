"""SQLite persistence; duration-weighted summaries exclude unknown intervals."""
import sqlite3,json,time,uuid
from pathlib import Path
from contextlib import contextmanager

class Store:
    def __init__(self,path):
        self.path=str(path)
        Path(path).parent.mkdir(parents=True,exist_ok=True)
        with self.db() as db:
            db.executescript('''PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,started REAL,ended REAL,status TEXT,last_tick REAL);
            CREATE TABLE IF NOT EXISTS samples(id INTEGER PRIMARY KEY,session_id TEXT REFERENCES sessions(id) ON DELETE CASCADE,t REAL,dt REAL,state TEXT,score REAL,payload TEXT);
            CREATE INDEX IF NOT EXISTS sample_session ON samples(session_id);
            CREATE TABLE IF NOT EXISTS preferences(id INTEGER PRIMARY KEY,data TEXT);
            ''')
            db.execute('BEGIN IMMEDIATE')
            columns = {row['name'] for row in db.execute('PRAGMA table_info(sessions)')}
            if 'source' not in columns:
                db.execute("ALTER TABLE sessions ADD COLUMN source TEXT NOT NULL DEFAULT 'legacy'")
            if 'snapshot' not in columns:
                db.execute("ALTER TABLE sessions ADD COLUMN snapshot TEXT NOT NULL DEFAULT '{}'")
            db.execute('CREATE INDEX IF NOT EXISTS session_started ON sessions(started,id)')
            db.execute("UPDATE sessions SET status='interrupted',ended=last_tick WHERE source='monitoring' AND status='running'")
            db.execute("UPDATE sessions SET status='paused',last_tick=NULL WHERE source='legacy' AND status='running'")
    @contextmanager
    def db(self):
        db=sqlite3.connect(self.path,timeout=10)
        db.row_factory=sqlite3.Row
        db.execute('PRAGMA foreign_keys=ON')
        try:
            yield db
            db.commit()
        finally:db.close()
    def settings(self):
        with self.db() as db:
            row=db.execute('SELECT data FROM preferences WHERE id=1').fetchone()
            return json.loads(row[0]) if row else {}
    def save_settings(self,data):
        with self.db() as db:db.execute('INSERT OR REPLACE INTO preferences VALUES(1,?)',(json.dumps(data),))
    def create(self):
        with self.db() as db:
            db.execute('BEGIN IMMEDIATE')
            if db.execute("SELECT 1 FROM sessions WHERE source='legacy' AND status!='ended'").fetchone():raise ValueError('End the existing session first')
            sid=str(uuid.uuid4());now=time.time()
            db.execute('INSERT INTO sessions(id,started,ended,status,last_tick) VALUES(?,?,NULL,?,?)',(sid,now,'running',now))
        return self.get(sid)
    def get(self,sid):
        with self.db() as db:
            row=db.execute('SELECT * FROM sessions WHERE id=?',(sid,)).fetchone()
            if not row:raise KeyError('Session not found')
            samples=[dict(r) for r in db.execute('SELECT * FROM samples WHERE session_id=? ORDER BY t,id',(sid,))]
        result=dict(row);result.pop('last_tick',None)
        snapshot = json.loads(result.pop('snapshot'))
        result.update(self.summarize(samples))
        if result['source'] == 'monitoring':
            observed = result['duration']
            end = result['ended'] if result['ended'] is not None else row['last_tick']
            elapsed = max(0, end - row['started'])
            result.update(snapshot, duration=elapsed, unobserved_time=max(0, elapsed-observed),
                          valid_observation_seconds=observed-result['durations']['Unknown'])
        else:
            result['valid_observation_seconds'] = result['duration']-result['durations']['Unknown']
        return result
    def samples(self,sid):
        with self.db() as db:
            if not db.execute('SELECT 1 FROM sessions WHERE id=?',(sid,)).fetchone():
                raise KeyError('Session not found')
            return [{**json.loads(r['payload']),'t':r['t'],'dt':r['dt']} for r in db.execute('SELECT * FROM samples WHERE session_id=? ORDER BY t,id',(sid,))]
    def list(self, start=None, end=None, *, status=None, sort='newest', search='', limit=None, offset=0):
        with self.db() as db:
            order = 'ASC' if sort == 'oldest' else 'DESC'
            filters = ("(? IS NULL OR started>=?) AND (? IS NULL OR started<?) "
                       "AND (? IS NULL OR status=?) AND instr(lower(id),lower(?))>0")
            params = (start,start,end,end,status,status,search)
            query = f'SELECT id FROM sessions WHERE {filters} ORDER BY started {order}, id {order}'
            if limit is not None:
                query += ' LIMIT ? OFFSET ?'
                params += (limit,offset)
            ids = [r[0] for r in db.execute(query,params)]
        sessions = []
        for sid in ids:
            try:
                sessions.append(self.get(sid))
            except KeyError:
                # Retention or a concurrent delete may have removed this session.
                continue
        return sessions

    def start_monitoring(self, started):
        sid = str(uuid.uuid4())
        settings = self.settings()
        if settings.get('retention_enabled') is True:
            self.prune(started-settings.get('retention_days',90)*86400)
        with self.db() as db:
            db.execute("INSERT INTO sessions(id,started,status,last_tick,source) VALUES(?,?,'running',?,'monitoring')",
                       (sid,started,started))
        return sid

    def record_monitoring(self, sid, timestamp, snapshot, event):
        with self.db() as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute("SELECT last_tick FROM sessions WHERE id=? AND status='running' AND source='monitoring'",(sid,)).fetchone()
            if not row or timestamp <= row['last_tick']:
                return
            if event:
                state, seconds, reason, quality = event
                payload = json.dumps(dict(state=state, reason=reason, evidence_quality=quality, score=None))
                prior = db.execute('SELECT id,t,payload FROM samples WHERE session_id=? ORDER BY id DESC LIMIT 1',(sid,)).fetchone()
                if prior and abs(prior['t']-(timestamp-seconds))<.001 and prior['payload']==payload:
                    db.execute('UPDATE samples SET t=?,dt=dt+? WHERE id=?',(timestamp,seconds,prior['id']))
                else:
                    db.execute('INSERT INTO samples(session_id,t,dt,state,score,payload) VALUES(?,?,?,?,NULL,?)',
                               (sid,timestamp,seconds,state,payload))
            db.execute('UPDATE sessions SET last_tick=?,snapshot=? WHERE id=?',(timestamp,json.dumps(snapshot),sid))

    def invalidate_monitoring_score(self, sid):
        with self.db() as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute("SELECT snapshot FROM sessions WHERE id=? AND status='running'", (sid,)).fetchone()
            if row:
                snapshot = json.loads(row['snapshot'])
                snapshot.update(average_score=None, coverage=0, current_focus_streak=0)
                db.execute('UPDATE sessions SET snapshot=? WHERE id=?', (json.dumps(snapshot),sid))

    def finalize_monitoring(self, sid, ended, status, max_gap):
        with self.db() as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute("SELECT last_tick,snapshot FROM sessions WHERE id=? AND source='monitoring' AND status='running'",(sid,)).fetchone()
            if row:
                summary = json.loads(row['snapshot'])
                if ended-row['last_tick']>max_gap:
                    summary['average_score'] = None
                    summary['current_focus_streak'] = 0
                db.execute('UPDATE sessions SET ended=?,status=?,snapshot=? WHERE id=?',
                           (max(ended,row['last_tick']),status,json.dumps(summary),sid))

    def prune(self, cutoff):
        with self.db() as db:
            db.execute("DELETE FROM sessions WHERE status IN ('ended','interrupted') AND started<?",(cutoff,))

    def delete_all(self):
        with self.db() as db:
            db.execute('BEGIN IMMEDIATE')
            if db.execute("SELECT 1 FROM sessions WHERE status IN ('running','paused')").fetchone():
                raise ValueError('End active sessions first')
            db.execute('DELETE FROM sessions')

    def transition(self,sid,action):
        with self.db() as db:
            row=db.execute('SELECT * FROM sessions WHERE id=?',(sid,)).fetchone()
            if not row:raise KeyError('Session not found')
            if row['source'] != 'legacy':raise ValueError('Control this session from Live Monitoring')
            allowed={'pause':('running','paused'),'resume':('paused','running'),'end':(('running','paused'),'ended')}
            before,after=allowed[action]
            if row['status'] not in (before if isinstance(before,tuple) else (before,)):raise ValueError('Invalid session transition')
            now=time.time()
            if row['status']=='running':self._gap(db,sid,row['last_tick'],now)
            db.execute('UPDATE sessions SET status=?,ended=?,last_tick=? WHERE id=?',(after,now if after=='ended' else None,now if after=='running' else None,sid))
        return self.get(sid)
    def _gap(self,db,sid,last,now):
        if last is not None and now>last:
            payload=dict(state='Unknown',score=None,reason='No observation',alert=False,streak=0)
            db.execute('INSERT INTO samples(session_id,t,dt,state,score,payload) VALUES(?,?,?,?,?,?)',(sid,now,now-last,'Unknown',None,json.dumps(payload)))
    def record(self,sid,result,now=None):
        now=now or time.time()
        with self.db() as db:
            row=db.execute('SELECT * FROM sessions WHERE id=?',(sid,)).fetchone()
            if not row or row['status']!='running' or row['source']!='legacy':raise ValueError('Session is not running')
            dt=max(0,now-(row['last_tick'] or now))
            # Missing transport intervals are unknown, never extrapolated as focus.
            if dt>1:
                self._gap(db,sid,row['last_tick'],now-.1);dt=.1
            payload={k:result[k] for k in ('state','score','reason','alert','streak','ear','gaze','yaw','pitch','roll','blink_count') if k in result}
            db.execute('INSERT INTO samples(session_id,t,dt,state,score,payload) VALUES(?,?,?,?,?,?)',(sid,now,dt,result['state'],result['score'],json.dumps(payload)))
            db.execute('UPDATE sessions SET last_tick=? WHERE id=?',(now,sid))
    def delete(self,sid):
        with self.db() as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT status FROM sessions WHERE id=?',(sid,)).fetchone()
            if not row:
                raise KeyError('Session not found')
            if row['status'] not in ('ended','interrupted'):
                raise ValueError('End the session before deleting it')
            db.execute('DELETE FROM sessions WHERE id=?',(sid,))
    @staticmethod
    def summarize(rows):
        durations={s:0 for s in ('Focused','Distracted','Drowsy','Unknown')}
        score_sum=valid=alerts=distractions=drowsiness=streak=longest=0
        previous=None
        for r in rows:
            durations[r['state']]+=r['dt']
            if r['score'] is not None:
                score_sum+=r['score']*r['dt'];valid+=r['dt']
            p=json.loads(r['payload']);alerts+=bool(p.get('alert'))
            if r['state']!=previous:
                distractions+=r['state']=='Distracted';drowsiness+=r['state']=='Drowsy'
            previous=r['state']
            streak=streak+r['dt'] if r['state']=='Focused' else 0
            longest=max(longest,streak)
        total=sum(durations.values())
        return dict(durations=durations,duration=total,average_score=round(score_sum/valid,1) if valid else None,coverage=round(100*valid/total,1) if total else 0,alerts=alerts,distractions=distractions,drowsiness=drowsiness,longest_streak=longest,focus_percentage=100*durations['Focused']/valid if valid else None)
