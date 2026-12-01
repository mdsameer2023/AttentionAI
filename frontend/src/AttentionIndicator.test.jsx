import React from 'react';
import {afterEach, describe, expect, it} from 'vitest';
import {cleanup, render, screen} from '@testing-library/react';
import AttentionIndicator from './AttentionIndicator';
import {diagnosticsSnapshot} from './Diagnostics';

afterEach(cleanup);

describe('live attention estimate', () => {
  it.each(['FOCUSED', 'DISTRACTED', 'DROWSY', 'UNKNOWN'])('renders %s and its color class', state => {
    render(<AttentionIndicator result={{
      attention_state: state, attention_reason: 'Reason from tracker',
      attention_evidence_quality: 'LIMITED', state_duration_ms: 2900
    }}/>);
    expect(screen.getByText(state).classList.contains('attention-state--' + state.toLowerCase())).toBe(true);
    expect(screen.getByText('Reason from tracker')).toBeTruthy();
    expect(screen.getByText('Evidence quality: limited · 2s in state')).toBeTruthy();
  });

  it('keeps UNKNOWN evidence consistent in the indicator and export', () => {
    const result = {
      frame_id:42, timestamp:1700000000123,
      attention_state:'UNKNOWN', attention_evidence_quality:'SUFFICIENT',
      attention_reason_code:'GAZE_UNCERTAIN', eye_state_left:'OPEN', eye_state_right:'OPEN',
      attention_evidence:{face_valid:true, eyes_valid:true, gaze_valid:false, consecutive_samples:0,
        head_pose_valid:'private', landmarks:[[1,2]]},
    };
    render(<AttentionIndicator result={result}/>);
    expect(screen.getByText('Evidence quality: insufficient')).toBeTruthy();
    const snapshot = diagnosticsSnapshot({result});
    expect(snapshot).toMatchObject({
      frame_id:42, timestamp:1700000000123, eyes:{left_state:'OPEN', right_state:'OPEN'},
      attention:{state:'UNKNOWN', evidence_quality:'INSUFFICIENT', reported_evidence_quality:'SUFFICIENT',
        reason_code:'GAZE_UNCERTAIN', evidence:{face_valid:true, eyes_valid:true, gaze_valid:false,
          head_pose_valid:null, consecutive_samples:0}},
    });
    expect(JSON.stringify(snapshot)).not.toMatch(/private|landmarks/);
  });

  it('clears an old state during recalibration and after disconnect or stop', () => {
    const result = {attention_state:'FOCUSED', attention_evidence_quality:'SUFFICIENT', state_duration_ms:1200};
    const {rerender} = render(<AttentionIndicator result={result}/>);
    const collecting = {...result, calibration:{status:'collecting'}, attention_evidence:{face_valid:true}};
    rerender(<AttentionIndicator result={collecting}/>);
    expect(diagnosticsSnapshot({result:collecting}).attention).toMatchObject({
      state:'UNKNOWN', evidence_quality:'INSUFFICIENT', reason_code:'CALIBRATING', evidence:null,
    });
    expect(screen.getByText('UNKNOWN')).toBeTruthy();
    expect(screen.getByText('Collecting a neutral baseline.')).toBeTruthy();
    expect(screen.queryByText('FOCUSED')).toBeNull();
    rerender(<AttentionIndicator result={null} error="Detection disconnected."/>);
    expect(screen.getByText('Detection disconnected.')).toBeTruthy();
    expect(screen.queryByText(/in state/)).toBeNull();
  });

  it('prompts for calibration and exports a safe snapshot', () => {
    const result = {
      attention_state:'UNKNOWN', calibration_required:true, classifier_version:'phase3-v1',
      attention_reason_code:'CALIBRATION_REQUIRED', attention_reason:'secret@example.invalid',
      attention_evidence:{private:'token-123'}, landmarks:[[1,2]]
    };
    render(<AttentionIndicator result={result}/>);
    expect(screen.getByText(/Calibrate with one face visible/)).toBeTruthy();
    const data = diagnosticsSnapshot({result});
    expect(data.attention.reason_code).toBe('CALIBRATION_REQUIRED');
    expect(data.attention.classifier_version).toBe('phase3-v1');
    expect(JSON.stringify(data)).not.toMatch(/secret|token-123|landmarks/);
  });
});
