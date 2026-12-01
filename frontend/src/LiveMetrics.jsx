import React from 'react';
import {Clock,Flame} from 'lucide-react';
import {duration} from './api';

const time = milliseconds => duration(Number.isFinite(milliseconds) ? Math.max(0,milliseconds)/1000 : 0);
const reasons = {
  CALIBRATION_REQUIRED:'Calibration required', NO_FACE:'Waiting for a face',
  MULTIPLE_FACES:'Keep one face visible', UNKNOWN_CLASSIFICATION:'Waiting for reliable attention classification',
  INVALID_OBSERVATION:'Waiting for stable face and eye tracking', SIGNAL_GAP:'Signal interrupted — waiting for fresh observations',
  STALE_FRAME:'Waiting for fresh observations', INSUFFICIENT_VALID_DURATION:'Collecting reliable observations…',
  LOW_EVIDENCE_COVERAGE:'Waiting for more reliable observations',
};

export function EstimatedScore({result,active,camera}) {
  const calibrating = result?.calibration?.status === 'collecting';
  const available = active && !calibrating && result?.score_available === true &&
    Number.isFinite(result.estimated_attention_score);
  const score = available ? Math.max(0,Math.min(100,result.estimated_attention_score)) : 0;
  const coverage = active && !calibrating && Number.isFinite(result?.score_valid_coverage)
    ? Math.round(Math.max(0,Math.min(1,result.score_valid_coverage))*100) : null;
  const label = !camera ? 'Camera offline' : !active ? 'Detection offline' : calibrating ? 'Calibrating' :
    available ? `${Math.round(score)} out of 100` : reasons[result?.score_unavailable_reason] || 'Insufficient data';
  return <div className="phase4-score">
    <h3>ESTIMATED ATTENTION SCORE</h3>
    <div className="phase4-gauge">
      <svg viewBox="0 0 160 88" aria-hidden="true">
        <path d="M 12 80 A 68 68 0 0 1 148 80" className="phase4-gauge-track" />
        <path d="M 12 80 A 68 68 0 0 1 148 80" className="phase4-gauge-fill"
          pathLength="100" strokeDasharray="100" strokeDashoffset={100-score} />
      </svg>
      <strong aria-label={label}>{available ? Math.round(score) : '—'}</strong>
    </div>
    <p>{available ? 'out of 100' : label}</p>
    {coverage !== null && <small>{coverage}% valid coverage · {time(result.score_evidence_duration_ms)} observed</small>}
  </div>;
}

export function SessionMetrics({result,active,camera,sessionElapsed,cameraElapsed,onRestart}) {
  const calibrating = result?.calibration?.status === 'collecting';
  const current = active && !calibrating && result?.streak_active ? result.current_focus_streak_ms : 0;
  return <section className="card session-control phase4-session" aria-labelledby="session-metrics-heading">
    <div className="card-heading"><h2 id="session-metrics-heading">Live session</h2><Clock size={17}/></div>
    <dl>
      <div><dt><Flame size={16}/> Current Focus Streak</dt><dd>{time(current)}</dd></div>
      <div><dt>Longest Focus Streak</dt><dd>{time(result?.longest_focus_streak_ms)}</dd></div>
      <div><dt>Total Focused Time</dt><dd>{time(result?.focused_time_ms)}</dd></div>
      <div><dt>Session Duration</dt><dd>{active ? duration(sessionElapsed) : '—'}</dd></div>
      <div><dt>Camera Run Time</dt><dd>{camera ? duration(cameraElapsed) : '—'}</dd></div>
    </dl>
    {camera && <button className="button secondary small" onClick={onRestart}>Restart detection</button>}
  </section>;
}
