import React from 'react';
import {attentionSnapshot} from './AttentionIndicator';

const number = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
const boolean = value => typeof value === 'boolean' ? value : null;
const choice = (value, allowed, fallback='UNKNOWN') => allowed.includes(value) ? value : fallback;
export function errorCategory(error) {
 if (!error) return null;
 const text=String(error).toLowerCase();
 if(text.includes('permission'))return 'CAMERA_PERMISSION_DENIED';
 if(text.includes('camera'))return 'CAMERA_ERROR';
 if(text.includes('calibration'))return 'CALIBRATION_ERROR';
 if(text.includes('backend'))return 'BACKEND_UNAVAILABLE';
 if(text.includes('model'))return 'MODEL_ERROR';
 if(text.includes('timed out'))return 'TIMEOUT';
 return 'PROCESSING_ERROR';
}
// Strict allowlist: never spread a socket result, error, device or settings object.
export function diagnosticsSnapshot(m) {
 const r=m.result||{},t=m.timing?.current||{};
 const attention=attentionSnapshot(r);
 const evidence=attention.reason_code==='CALIBRATING'?null:r.attention_evidence;
 return {
  schema_version:1,
  camera_status:m.camera?'RUNNING':m.pending?'STARTING':'STOPPED',
  backend_connected:m.backendConnected===true,
  detection_status:choice(m.status,['idle','connecting','loading','active','error','disconnected','stopped'],'idle'),
  frame_id:number(r.frame_id), timestamp:number(r.timestamp),
  inference_fps:number(r.fps), processing_ms:number(r.processing_ms),
  frame_timings_ms:{capture:number(t.capture_ms),encoding:number(t.encoding_ms),roundtrip:number(t.roundtrip_ms),transport_overhead:number(t.transport_overhead_ms),total:number(t.total_ms)},
  face_count:number(r.face_count), face_state:r.face_count>1?'MULTIPLE':r.face_count===1?'ONE':r.face_count===0?'NONE':'UNKNOWN',
  eyes:{left_ear:number(r.ear_left),right_ear:number(r.ear_right),average_ear:number(r.ear_average),state:choice(r.eye_state,['OPEN','CLOSED','UNKNOWN']),
    left_state:choice(r.eye_state_left,['OPEN','CLOSED','UNKNOWN']),right_state:choice(r.eye_state_right,['OPEN','CLOSED','UNKNOWN'])},
  blink_count:number(r.blink_count),
  gaze:choice(r.gaze_direction,['CENTER','LEFT','RIGHT','UP','DOWN','UNKNOWN']),
  head:{direction:choice(r.head_direction,['FORWARD','LEFT','RIGHT','UP','DOWN','TILTED','UNKNOWN']),yaw:number(r.yaw),pitch:number(r.pitch),roll:number(r.roll)},
  calibration:{status:choice(r.calibration?.status,['idle','collecting','success','failed','cancelled'],'idle'),progress:number(r.calibration?.progress),duration_ms:number(m.calibrationDuration?.current)},
  last_processing_error:errorCategory(m.lastError?.current||m.error),
  preview_mirrored:m.mirror===true,
  live_score:r.score_method_version==='phase4-v1'?{
   value:r.score_available===true?number(r.estimated_attention_score):null,
   available:r.score_available===true, coverage:number(r.score_valid_coverage),
   reason:choice(r.score_unavailable_reason,['SCORE_READY','STALE_FRAME','SIGNAL_GAP','NO_FACE','MULTIPLE_FACES','CALIBRATION_REQUIRED','UNKNOWN_CLASSIFICATION','INVALID_OBSERVATION','INSUFFICIENT_VALID_DURATION','LOW_EVIDENCE_COVERAGE'],null),
   last_updated_ms:number(r.score_last_updated_ms),
   evidence_duration_ms:number(r.score_evidence_duration_ms),method_version:'phase4-v1',
   current_streak_ms:number(r.current_focus_streak_ms),longest_streak_ms:number(r.longest_focus_streak_ms),
   focused_time_ms:number(r.focused_time_ms),alert_eligible:r.alert_eligible===true,
  }:null,
  attention:{
   ...attention,
   reported_evidence_quality:attention.reason_code!=='CALIBRATING'&&attention.state==='UNKNOWN'&&r.attention_evidence_quality==='SUFFICIENT'?'SUFFICIENT':null,
   evidence:evidence?{
    face_valid:boolean(evidence.face_valid),eyes_valid:boolean(evidence.eyes_valid),
    gaze_valid:boolean(evidence.gaze_valid),head_pose_valid:boolean(evidence.head_pose_valid),
    consecutive_samples:number(evidence.consecutive_samples),evidence_duration_ms:number(evidence.evidence_duration_ms),
    eye_closure_ms:number(evidence.eye_closure_ms),
   }:null,
  },
 };
}
export function downloadDiagnostics(snapshot) {
 const blob=new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;link.download='attentionai-diagnostics.json';link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export default function Diagnostics({monitor,enabled=false}) {
 if(!enabled)return null;
 const data=diagnosticsSnapshot(monitor);
 return <details className="card detection-options diagnostics"><summary>Developer diagnostics</summary>
  <p>Current connection only. Timings are milliseconds; roundtrip includes backend processing. CPU and preview smoothness require external observation. Export excludes images, landmarks, device identifiers and raw errors.</p>
  <pre aria-label="Monitoring diagnostics">{JSON.stringify(data,null,2)}</pre>
  <button className="button secondary small" onClick={()=>downloadDiagnostics(diagnosticsSnapshot(monitor))}>Export diagnostics JSON</button>
 </details>;
}
