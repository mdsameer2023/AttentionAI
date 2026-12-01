"""Temporal attention classification. All times are monotonic seconds."""
from collections import deque
import math

DEFAULTS = dict(ear_threshold=.21, drowsy_seconds=1.5, distraction_seconds=2.5,
                sensitivity=1.0, cooldown=20, volume=.7, audio=True, fps=10,
                mirror=True, resolution=640, retention_days=90,
                weights=[.30,.25,.25,.20])

class AttentionEngine:
    def __init__(self, settings=None):
        self.settings = {**DEFAULTS, **(settings or {})}
        self.closed_at = self.away_at = self.focus_at = None
        self.blinks = deque()
        self.blink_count = 0
        self.scores = deque()
        self.ears = deque(maxlen=3)
        self.state = 'Unknown'
        self.baseline = None
        self.calibration = []
        self.calibrating = False
        self.last_alert = -1e9
        self.last_t = None

    def calibrate(self):
        self.calibration = []
        self.calibrating = True

    def update(self, measurement, t):
        if self.last_t is not None and t-self.last_t > 1:
            self.closed_at = self.away_at = self.focus_at = None
            self.ears.clear()
            self.scores.clear()
        self.last_t = t
        m = measurement or {}
        if not m.get('valid', False):
            self.closed_at = self.away_at = self.focus_at = None
            self.ears.clear()
            self.scores.clear()
            self.state = 'Unknown'
            return dict(state='Unknown',score=None,reason=m.get('reason','Face not detected'),
                        blink_count=self.blink_count,blink_rate=0,closure=0,streak=0,alert=False,
                        calibrated=self.baseline is not None,calibration_progress=len(self.calibration))
        if self.calibrating:
            self.calibration.append([m[k] for k in ('ear','gx','gy','yaw','pitch')])
            if len(self.calibration)>=30:
                self.baseline = [sum(x[i] for x in self.calibration)/len(self.calibration) for i in range(5)]
                self.calibrating=False
        base = self.baseline or [.30,.5,.5,0,0]
        self.ears.append(m['ear'])
        ear = sum(self.ears)/len(self.ears)
        threshold = self.settings['ear_threshold'] if self.baseline is None else base[0]*.68
        closed = ear < threshold + (.015 if self.closed_at is not None else 0)
        if closed and self.closed_at is None: self.closed_at=t
        closure = t-self.closed_at if self.closed_at is not None else 0
        if not closed and self.closed_at is not None:
            if .06 <= closure <= .8:
                self.blinks.append(t)
                self.blink_count+=1
            self.closed_at=None
            closure=0
        while self.blinks and t-self.blinks[0]>60: self.blinks.popleft()
        yaw,pitch=m['yaw']-base[3],m['pitch']-base[4]
        gx,gy=m['gx']-base[1],m['gy']-base[2]
        sensitivity=self.settings['sensitivity']
        gaze = 'Center'
        if abs(gx)>.18/sensitivity: gaze='Right' if gx>0 else 'Left'
        elif abs(gy)>.22/sensitivity: gaze='Down' if gy>0 else 'Up'
        head_away=abs(yaw)>25/sensitivity or abs(pitch)>22/sensitivity
        away=gaze!='Center' or head_away
        if away and self.away_at is None: self.away_at=t
        if not away: self.away_at=None
        if closure>=self.settings['drowsy_seconds']:
            state,reason='Drowsy','Prolonged eye closure'
        elif self.away_at is not None and t-self.away_at>=self.settings['distraction_seconds']:
            state,reason='Distracted','Head turned' if head_away else 'Looking away'
        else: state,reason='Focused','Eyes toward your study space'
        if state=='Focused' and not away and not closed:
            if self.focus_at is None: self.focus_at=t
        else: self.focus_at=None
        streak=t-self.focus_at if self.focus_at is not None else 0
        components=[max(0,1-max(abs(gx)/.35,abs(gy)/.4)),max(0,1-max(abs(yaw)/50,abs(pitch)/45)),0 if closed else 1,min(1,streak/10)]
        weights=self.settings['weights']
        raw=100*sum(a*b for a,b in zip(components,weights))/sum(weights)
        self.scores.append((t,raw))
        while self.scores and t-self.scores[0][0]>3: self.scores.popleft()
        alert=state in ('Distracted','Drowsy') and t-self.last_alert>=self.settings['cooldown']
        if alert:self.last_alert=t
        self.state=state
        return dict(state=state,reason=reason,score=round(sum(s for _,s in self.scores)/len(self.scores),1),
                    ear=round(ear,3),gaze=gaze,yaw=round(yaw,1),pitch=round(pitch,1),roll=round(m['roll'],1),
                    blink_count=self.blink_count,blink_rate=len(self.blinks),closure=round(closure,2),
                    streak=round(streak,1),alert=alert,calibrated=self.baseline is not None,
                    calibration_progress=len(self.calibration))
