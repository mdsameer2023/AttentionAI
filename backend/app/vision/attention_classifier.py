"""Classify observed visual behavior on one monitoring connection."""

from dataclasses import dataclass, field
import math


# Values are seconds. Geometry thresholds are supplied by DetectionTracker.
TIMING_LIMITS = {
    'focus_seconds': (0.4, 3.0, 0.8),
    'distraction_seconds': (0.5, 8.0, 2.0),
    'closure_seconds': (0.9, 5.0, 1.5),
    'blink_grace_seconds': (0.0, 0.8, 0.4),
    'signal_gap_seconds': (0.4, 1.0, 0.75),
    'recovery_seconds': (0.2, 3.0, 0.6),
}

REASONS = {
    'CALIBRATION_REQUIRED': 'Calibrate with one face visible.',
    'CALIBRATING': 'Collecting a neutral baseline.',
    'NO_FACE': 'No face detected.',
    'MULTIPLE_FACES': 'Multiple faces detected.',
    'INVALID_LANDMARKS': 'Face landmarks are unreliable.',
    'EYES_UNCERTAIN': 'Both eyes could not be classified consistently.',
    'GAZE_UNCERTAIN': 'Gaze is unreliable.',
    'POSE_UNCERTAIN': 'Head pose is unreliable.',
    'STALE_SAMPLE': 'Out-of-order observation discarded.',
    'SIGNAL_GAP': 'Signal interrupted. Rebuilding evidence.',
    'GATHERING_EVIDENCE': 'Waiting for stable observations.',
    'BRIEF_CLOSURE': 'Brief closure within blink tolerance.',
    'CLOSURE_PENDING': 'Checking sustained eye closure.',
    'AWAY_PENDING': 'Checking whether the deviation persists.',
    'RECOVERY_PENDING': 'Checking whether neutral signals persist.',
    'STABLE_NEUTRAL': 'Stable calibrated gaze, head pose and open eyes.',
    'SUSTAINED_GAZE': 'Sustained off-center gaze.',
    'SUSTAINED_HEAD': 'Sustained head deviation.',
    'SUSTAINED_CLOSURE': 'Sustained closure observed in both eyes.',
}


def finite(value):
    return type(value) in (float, int) and math.isfinite(value)


@dataclass
class Dwell:
    """A timed run of consecutive observations for the same evidence."""
    key: str | None = None
    started: float = 0.0
    samples: int = 0

    def observe(self, key, now):
        if key != self.key:
            self.key, self.started, self.samples = key, now, 0
        self.samples += 1
        return now - self.started


@dataclass
class AttentionClassifier:
    options: dict = field(default_factory=dict)
    last_time: float | None = field(init=False, default=None)
    state: str = field(init=False, default='UNKNOWN')
    since: float | None = field(init=False, default=None)
    dwell: Dwell = field(init=False, default_factory=Dwell)

    def reset(self):
        self.last_time = self.since = None
        self.state = 'UNKNOWN'
        self.dwell = Dwell()

    def update(self, result, now, baseline, *, stream_gap=False):
        elapsed = 0.0
        required = not (
            baseline is not None and len(baseline) == 7
            and all(finite(value) for value in baseline)
            and all(.12 < value < .6 for value in baseline[:2])
        )
        calibrating = result['calibration']['status'] == 'collecting'
        face = result['face_count'] == 1 and result['detection_status'] == 'ACTIVE'
        eyes = (
            all(finite(result[k]) and 0 <= result[k] <= .8 for k in ('ear_left', 'ear_right'))
            and result['eye_state_left'] == result['eye_state_right']
            and result['eye_state_left'] in ('OPEN', 'CLOSED')
        )
        gaze = result['gaze_direction'] in ('CENTER', 'LEFT', 'RIGHT', 'UP', 'DOWN')
        pose = (
            all(finite(result[k]) for k in ('yaw', 'pitch', 'roll'))
            and result['head_direction'] in ('FORWARD', 'LEFT', 'RIGHT', 'UP', 'DOWN', 'TILTED')
        )
        evidence = dict(face_valid=face, eyes_valid=eyes, gaze_valid=gaze, head_pose_valid=pose)

        def finish(state, reason, quality='INSUFFICIENT', *, discard=False):
            if discard:
                self.dwell = Dwell()
            if self.since is None or state != self.state:
                self.state, self.since = state, now
            return dict(
                attention_state=state,
                attention_evidence_quality=quality,
                attention_reason_code=reason,
                attention_reason=REASONS[reason],
                attention_evidence={
                    **evidence,
                    'evidence_duration_ms': round(elapsed * 1000),
                    'consecutive_samples': self.dwell.samples,
                    'eye_closure_ms': round(elapsed * 1000) if self.dwell.key == 'closed' else 0,
                },
                state_duration_ms=round(max(0.0, now - self.since) * 1000),
                calibration_required=required,
                classifier_version='phase3-v1',
            )

        if self.last_time is not None and now <= self.last_time:
            self.state, self.since, self.dwell = 'UNKNOWN', self.last_time, Dwell()
            return finish('UNKNOWN', 'STALE_SAMPLE', discard=True)
        gap = stream_gap or (
            self.last_time is not None and now - self.last_time > self.options.get('signal_gap_seconds', .75)
        )
        self.last_time = now
        for invalid, reason in (
            (calibrating, 'CALIBRATING'),
            (result['face_count'] == 0, 'NO_FACE'),
            (result['face_count'] > 1, 'MULTIPLE_FACES'),
            (not face, 'INVALID_LANDMARKS'),
            (required, 'CALIBRATION_REQUIRED'),
            (gap, 'SIGNAL_GAP'),
            (not eyes, 'EYES_UNCERTAIN'),
        ):
            if invalid:
                return finish('UNKNOWN', reason, discard=True)

        if result['eye_state_left'] == 'CLOSED':
            elapsed = self.dwell.observe('closed', now)
            if elapsed >= self.options.get('closure_seconds', 1.5) and self.dwell.samples >= 3:
                return finish('DROWSY', 'SUSTAINED_CLOSURE', 'SUFFICIENT')
            if self.state == 'FOCUSED' and elapsed <= self.options.get('blink_grace_seconds', .4):
                return finish('FOCUSED', 'BRIEF_CLOSURE', 'LIMITED')
            return finish('UNKNOWN', 'CLOSURE_PENDING', 'LIMITED')

        if not pose:
            return finish('UNKNOWN', 'POSE_UNCERTAIN', discard=True)
        head_away = result['head_direction'] != 'FORWARD'
        # A large, reliable head turn often makes iris gaze unavailable.
        if head_away or (gaze and result['gaze_direction'] != 'CENTER'):
            reason = 'SUSTAINED_HEAD' if head_away else 'SUSTAINED_GAZE'
            elapsed = self.dwell.observe(reason, now)
            if elapsed >= self.options.get('distraction_seconds', 2.0) and self.dwell.samples >= 3:
                return finish('DISTRACTED', reason, 'SUFFICIENT')
            if self.state == 'FOCUSED' and gaze:
                return finish('FOCUSED', 'AWAY_PENDING', 'LIMITED')
            return finish('UNKNOWN', 'AWAY_PENDING', 'LIMITED')
        if not gaze:
            return finish('UNKNOWN', 'GAZE_UNCERTAIN', discard=True)

        elapsed = self.dwell.observe('neutral', now)
        if self.state == 'FOCUSED':
            return finish('FOCUSED', 'STABLE_NEUTRAL', 'SUFFICIENT')
        recovery = self.state in ('DROWSY', 'DISTRACTED')
        if recovery and elapsed < self.options.get('recovery_seconds', .6):
            # Do not keep a drowsy warning once both eyes are reliably observed open.
            if self.state == 'DISTRACTED':
                return finish('DISTRACTED', 'RECOVERY_PENDING', 'LIMITED')
        if elapsed >= self.options.get('focus_seconds', .8) and self.dwell.samples >= 3:
            return finish('FOCUSED', 'STABLE_NEUTRAL', 'SUFFICIENT')
        return finish('UNKNOWN', 'GATHERING_EVIDENCE', 'LIMITED')
