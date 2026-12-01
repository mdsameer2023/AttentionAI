import React from 'react';

const states = ['FOCUSED', 'DISTRACTED', 'DROWSY', 'UNKNOWN'];
const qualities = ['SUFFICIENT', 'LIMITED', 'INSUFFICIENT'];
const reasonCodes = [
  'CALIBRATION_REQUIRED', 'CALIBRATING', 'NO_FACE', 'MULTIPLE_FACES',
  'INVALID_LANDMARKS', 'EYES_UNCERTAIN', 'GAZE_UNCERTAIN', 'POSE_UNCERTAIN',
  'STALE_SAMPLE', 'SIGNAL_GAP', 'GATHERING_EVIDENCE', 'BRIEF_CLOSURE',
  'CLOSURE_PENDING', 'AWAY_PENDING', 'RECOVERY_PENDING', 'STABLE_NEUTRAL',
  'SUSTAINED_GAZE', 'SUSTAINED_HEAD', 'SUSTAINED_CLOSURE',
];

export function attentionSnapshot(result) {
  const live = result?.calibration?.status !== 'collecting';
  const hasState = live && states.includes(result?.attention_state);
  const state = hasState ? result.attention_state : 'UNKNOWN';
  const quality = result?.attention_evidence_quality;
  const validQuality = hasState && qualities.includes(quality) && !(state === 'UNKNOWN' && quality === 'SUFFICIENT');
  const milliseconds = result?.state_duration_ms;
  return {
    state,
    evidence_quality: validQuality ? quality : 'INSUFFICIENT',
    reason_code: !live ? 'CALIBRATING' : reasonCodes.includes(result?.attention_reason_code)
      ? result.attention_reason_code : null,
    state_duration_ms: live && Number.isFinite(milliseconds) && milliseconds >= 0 ? milliseconds : null,
    classifier_version: result?.classifier_version === 'phase3-v1' ? 'phase3-v1' : null,
    calibration_required: live && result?.calibration_required === true,
  };
}

export default function AttentionIndicator({ result, error }) {
  const info = attentionSnapshot(result);
  let reason = error || result?.attention_reason || 'Waiting for live classification.';
  if (info.reason_code === 'CALIBRATING') reason = 'Collecting a neutral baseline.';
  else if (info.calibration_required) reason = 'Calibrate with one face visible to estimate visual attention.';

  return (
    <div className="attention-status" aria-label="Visual attention estimate">
      <p aria-live="polite" aria-atomic="true">
        <strong className={`attention-state attention-state--${info.state.toLowerCase()}`}>
          {info.state}
        </strong>
        <span>{reason}</span>
      </p>
      <small>
        Evidence quality: {info.evidence_quality.toLowerCase()}
        {info.state_duration_ms !== null && ` · ${Math.floor(info.state_duration_ms / 1000)}s in state`}
      </small>
    </div>
  );
}
