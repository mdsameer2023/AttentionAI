"""Heuristic visual-attention estimate, not a measure of cognitive attention."""

import math


class AttentionScore:
    def __init__(self):
        self.area = self.seconds = 0.0
        self.previous = self.last_time = self.closed_since = None

    def update(self, result, now):
        dt = now - self.last_time if self.last_time is not None else 0
        if dt > .75:
            self.previous = self.closed_since = None
        self.last_time = now
        valid = (result['calibrated'] and result['calibration']['status'] != 'collecting'
                 and result['detection_status'] == 'ACTIVE' and result['face_count'] == 1
                 and result['eye_state'] in ('OPEN', 'CLOSED')
                 and all(result[k] is not None and math.isfinite(result[k]) for k in ('yaw', 'pitch', 'roll')))
        value = None
        if valid and result['eye_state'] == 'CLOSED':
            if self.closed_since is None:
                self.closed_since = now
            # Brief blinks keep the previous estimate; sustained closure scores zero.
            value = self.previous if now - self.closed_since <= .35 else 0.0
        elif valid and result['gaze_direction'] != 'UNKNOWN':
            self.closed_since = None
            # Small neutral head movements are tolerated; larger turns reduce alignment.
            deviation = max(abs(result['yaw']) / 30, abs(result['pitch']) / 25,
                            abs(result['roll']) / 30)
            head = max(0.0, min(1.0, (1.0 - deviation) / .7))
            gaze = 1.0 if result['gaze_direction'] == 'CENTER' else 0.0
            value = 40.0 + 35.0 * gaze + 25.0 * head
        else:
            self.closed_since = None
        # Trapezoidal time weighting avoids bias from changing inference FPS.
        # Missing data and gaps are excluded, never counted as attentive time.
        if value is not None and self.previous is not None and 0 < dt <= .75:
            self.area += (self.previous + value) * .5 * dt
            self.seconds += dt
        self.previous = value
        if value is None or self.seconds < 1.0:
            return None
        return round(max(0.0, min(100.0, self.area / self.seconds)), 1)



class LiveAttention:
    """Transient metrics driven only by accepted observations."""

    def __init__(self, gap_limit, started=None):
        self.started = started
        self.gap_limit = gap_limit
        self.last_time = None
        self.focus_since = self.streak_updated = None
        self.longest = self.focused = 0.0
        self.reset_score()

    def reset_score(self):
        self.score_started = self.last_score_at = self.previous_score = None
        self.area = self.valid_seconds = 0.0
        self.focus_since = self.streak_updated = None

    def update(self, result, now, wall_ms, value, *, stream_gap=False, stale_frame=False):
        if self.started is None:
            self.started = now
        dt = now - self.last_time if self.last_time is not None else 0
        contiguous = 0 < dt <= self.gap_limit and not stream_gap and not stale_frame
        fresh = self.last_time is None or dt > 0
        if fresh:
            self.last_time = now

        state = result['attention_state']
        quality = result['attention_evidence_quality']
        reason = result['attention_reason_code']
        calibrated = result['calibrated'] and not result['calibration_required']
        usable = (fresh and calibrated and result['calibration']['status'] != 'collecting'
                  and not stream_gap and not stale_frame and reason not in ('SIGNAL_GAP', 'STALE_SAMPLE'))
        grace = quality == 'LIMITED' and reason in ('BRIEF_CLOSURE', 'AWAY_PENDING')
        focused = usable and state == 'FOCUSED' and (quality == 'SUFFICIENT' or grace)
        streak = 0.0
        if focused:
            if self.focus_since is None or not contiguous:
                self.focus_since = now
            else:
                self.focused += dt
                streak = now - self.focus_since
                self.longest = max(self.longest, streak)
            self.streak_updated = wall_ms
        else:
            if self.focus_since is not None:
                self.streak_updated = wall_ms
            self.focus_since = None

        if usable and self.score_started is None:
            self.score_started = now
        scorable_state = (quality == 'SUFFICIENT' and state in ('FOCUSED', 'DISTRACTED', 'DROWSY')
                          or focused and grace)
        score_value = value if (usable and scorable_state and value is not None
                                and math.isfinite(value)) else None
        if contiguous and self.previous_score is not None and score_value is not None:
            self.area += (self.previous_score + score_value) * .5 * dt
            self.valid_seconds += dt
            self.last_score_at = wall_ms
        self.previous_score = score_value
        span = max(0.0, now - self.score_started) if self.score_started is not None else 0.0
        coverage = min(1.0, self.valid_seconds / span) if span else 0.0
        available = score_value is not None and self.valid_seconds >= 2.0 and coverage >= .60
        if available:
            score_reason = 'SCORE_READY'
        elif stale_frame or not fresh or reason == 'STALE_SAMPLE':
            score_reason = 'STALE_FRAME'
        elif stream_gap or reason == 'SIGNAL_GAP' or (dt > self.gap_limit and self.last_time is not None):
            score_reason = 'SIGNAL_GAP'
        elif reason in ('NO_FACE', 'MULTIPLE_FACES'):
            score_reason = reason
        elif not calibrated or result['calibration']['status'] == 'collecting':
            score_reason = 'CALIBRATION_REQUIRED'
        elif state == 'UNKNOWN':
            score_reason = 'UNKNOWN_CLASSIFICATION'
        elif score_value is None:
            score_reason = 'INVALID_OBSERVATION'
        elif self.valid_seconds < 2.0:
            score_reason = 'INSUFFICIENT_VALID_DURATION'
        else:
            score_reason = 'LOW_EVIDENCE_COVERAGE'
        alert = usable and quality == 'SUFFICIENT' and (
            (state == 'DISTRACTED' and reason in ('SUSTAINED_GAZE', 'SUSTAINED_HEAD'))
            or (state == 'DROWSY' and reason == 'SUSTAINED_CLOSURE')
        )
        return dict(
            estimated_attention_score=round(max(0.0, min(100.0, self.area / self.valid_seconds)), 1)
            if available else None,
            score_available=available, score_unavailable_reason=score_reason,
            score_evidence_duration_ms=round(self.valid_seconds * 1000),
            score_valid_coverage=round(coverage, 4), score_last_updated_ms=self.last_score_at,
            score_method_version='phase4-v1', current_focus_streak_ms=round(streak * 1000),
            longest_focus_streak_ms=round(self.longest * 1000), focused_time_ms=round(self.focused * 1000),
            active_state=state if usable else 'UNKNOWN', streak_active=focused,
            streak_last_updated_ms=self.streak_updated,
            session_elapsed_ms=round(max(0.0, now - self.started) * 1000), alert_eligible=alert,
        )
