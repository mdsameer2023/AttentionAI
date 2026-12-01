import React from 'react';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import AlertControls from './AlertControls';
import {EstimatedScore,SessionMetrics} from './LiveMetrics';
import {alertDefaults,alertKind,readAlertPreferences} from './alertAudio';
import {diagnosticsSnapshot} from './Diagnostics';

const focused = {attention_state:'FOCUSED',attention_evidence_quality:'SUFFICIENT',state_duration_ms:1000};
const distracted = {attention_state:'DISTRACTED',attention_evidence_quality:'SUFFICIENT',
  attention_reason_code:'SUSTAINED_GAZE',state_duration_ms:1000,alert_eligible:true};
const drowsy = {...distracted,attention_state:'DROWSY',attention_reason_code:'SUSTAINED_CLOSURE'};
const unknown = {attention_state:'UNKNOWN',attention_evidence_quality:'LIMITED'};
let audio, playback, gain, blocked, now;
class TestContext {
  state='suspended';
  destination={};
  currentTime=1;
  constructor(){audio.push(this)}
  resume=vi.fn(async()=>{if(blocked)throw Error('blocked');this.state='running'});
  createGain=vi.fn(()=>({gain:{setValueAtTime:vi.fn(),linearRampToValueAtTime:gain},connect:vi.fn(),disconnect:vi.fn()}));
  createOscillator=vi.fn(()=>{
    const oscillator={onended:null,frequency:{setValueAtTime:vi.fn()},connect:vi.fn(),disconnect:vi.fn(),start:vi.fn(),stop:vi.fn()};
    playback.push(oscillator);
    return oscillator;
  });
  close=vi.fn(async()=>{this.state='closed'});
}
const enable = async()=>act(async()=>fireEvent.click(screen.getByRole('button',{name:'Enable Audio Alerts'})));
const finish = () => act(()=>playback.at(-1).onended?.());
beforeEach(()=>{
  audio=[];playback=[];gain=vi.fn();blocked=false;now=0;
  const values = new Map();
  vi.stubGlobal('localStorage',{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)});
  vi.stubGlobal('AudioContext',TestContext);
  vi.spyOn(performance,'now').mockImplementation(()=>now);
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks()});

describe('live session dashboard',()=>{
  it('shows a distinct unavailable, calibrating, offline, and measured score',()=>{
    const result={score_available:true,estimated_attention_score:84,score_valid_coverage:.91,score_evidence_duration_ms:45000};
    const {rerender}=render(<EstimatedScore active camera result={{...result,score_available:false}}/>);
    expect(screen.getAllByLabelText('Insufficient data').length).toBe(1);
    expect(screen.queryByText('84')).toBeNull();
    rerender(<EstimatedScore active camera result={result}/>);
    expect(screen.getByLabelText('84 out of 100')).toBeTruthy();
    expect(screen.getByText(/91% valid coverage/)).toBeTruthy();
    rerender(<EstimatedScore active camera result={{...result,calibration:{status:'collecting'}}}/>);
    expect(screen.getByLabelText('Calibrating')).toBeTruthy();
    rerender(<EstimatedScore active={false} camera={false} result={result}/>);
    expect(screen.getByLabelText('Camera offline')).toBeTruthy();
  });

  it('shows the backend score reason and exports safe reason metadata',()=>{
    const result={score_method_version:'phase4-v1',score_available:false,
      score_unavailable_reason:'LOW_EVIDENCE_COVERAGE',score_last_updated_ms:123};
    render(<EstimatedScore active camera result={result}/>);
    expect(screen.getByText('Waiting for more reliable observations')).toBeTruthy();
    expect(diagnosticsSnapshot({result}).live_score).toMatchObject({
      reason:'LOW_EVIDENCE_COVERAGE',last_updated_ms:123,
    });
  });

  it('distinguishes observed focus from monitoring and camera elapsed time',()=>{
    const result={streak_active:true,current_focus_streak_ms:2000,longest_focus_streak_ms:4000,focused_time_ms:6000};
    const {rerender}=render(<SessionMetrics result={result} active camera sessionElapsed={10} cameraElapsed={15}/>);
    for (const displayed of ['00:00:02','00:00:04','00:00:06','00:00:10','00:00:15']) {
      expect(screen.getByText(displayed)).toBeTruthy();
    }
    rerender(<SessionMetrics result={{...result,streak_active:false}} active camera sessionElapsed={12} cameraElapsed={17}/>);
    expect(screen.queryByText('00:00:02')).toBeNull();
    expect(screen.getByText('00:00:04')).toBeTruthy();
    expect(screen.getByText('00:00:12')).toBeTruthy();
  });

  it('exports only allowlisted score metadata',()=>{
    const data=diagnosticsSnapshot({result:{score_method_version:'phase4-v1',score_available:true,
      estimated_attention_score:70,score_valid_coverage:.8,raw_image:'private',landmarks:[[1,2]]}});
    expect(data.live_score).toMatchObject({value:70,available:true,coverage:.8});
    expect(JSON.stringify(data)).not.toMatch(/private|landmarks/);
  });
});

describe('local audio alerts',()=>{
  it('requires explicit interaction, supports test sound and cleans up on disable',async()=>{
    render(<AlertControls active result={drowsy}/>);
    expect(audio).toHaveLength(0);
    expect(screen.getByRole('button',{name:'Test sound'}).disabled).toBe(true);
    await enable();
    expect(audio[0].resume).toHaveBeenCalledOnce();
    expect(playback).toHaveLength(0);
    fireEvent.click(screen.getByRole('button',{name:'Test sound'}));
    expect(playback).toHaveLength(1);
    expect(screen.getByText('Test sound started.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Disable Audio Alerts'}));
    expect(playback[0].disconnect).toHaveBeenCalledOnce();
    expect(screen.getByRole('button',{name:'Test sound'}).disabled).toBe(true);
  });

  it('reports a blocked context and never claims a sound started',async()=>{
    blocked=true;
    render(<AlertControls active result={focused}/>);
    await enable();
    expect(screen.getByText(/audio is blocked/)).toBeTruthy();
    expect(playback).toHaveLength(0);
    expect(screen.getByRole('button',{name:'Test sound'}).disabled).toBe(true);
  });

  it('applies volume, mute, and validated persisted preferences',async()=>{
    localStorage.setItem('attentionai.alerts.v1',JSON.stringify({muted:false,volume:99,cooldown:4}));
    expect(readAlertPreferences()).toEqual(alertDefaults);
    const {rerender}=render(<AlertControls active result={focused}/>);
    await enable();
    fireEvent.click(screen.getByText('Alert settings'));
    fireEvent.change(screen.getByRole('slider',{name:'Alert volume'}),{target:{value:'0.5'}});
    fireEvent.click(screen.getByRole('button',{name:'Test sound'}));
    expect(gain).toHaveBeenCalledWith(.5*.23,expect.any(Number));
    fireEvent.click(screen.getByRole('button',{name:'Mute audio alerts'}));
    expect(playback[0].disconnect).toHaveBeenCalledOnce();
    expect(readAlertPreferences()).toMatchObject({muted:true,volume:.5});
    rerender(<AlertControls active result={drowsy}/>);
    expect(playback).toHaveLength(1);
  });

  it('deduplicates each warning episode and enforces cooldown across warning types',async()=>{
    const {rerender}=render(<AlertControls active result={focused}/>);
    await enable();
    rerender(<AlertControls active result={distracted}/>);
    expect(playback).toHaveLength(1);
    finish();
    now=25000;
    rerender(<AlertControls active result={{...distracted,state_duration_ms:2000}}/>);
    expect(playback).toHaveLength(1);
    rerender(<AlertControls active result={focused}/>);
    rerender(<AlertControls active result={drowsy}/>);
    expect(playback).toHaveLength(2);
    finish();
    rerender(<AlertControls active result={unknown}/>);
    now=26000;
    rerender(<AlertControls active result={distracted}/>);
    expect(playback).toHaveLength(2);
    now=46000;
    rerender(<AlertControls active result={{...distracted,state_duration_ms:22000}}/>);
    expect(playback).toHaveLength(3);
  });

  it.each(['disconnect','stop','stale result','hidden tab'])('cleans up active playback on %s',async reason=>{
    const {rerender}=render(<AlertControls active result={focused}/>);
    await enable();
    rerender(<AlertControls active result={drowsy}/>);
    expect(playback).toHaveLength(1);
    if(reason==='hidden tab'){
      vi.spyOn(document,'hidden','get').mockReturnValue(true);
      fireEvent(document,new Event('visibilitychange'));
    }else if(reason==='stale result'){
      rerender(<AlertControls active result={{...unknown,attention_reason_code:'SIGNAL_GAP'}}/>);
    }else{
      rerender(<AlertControls active={false} result={null}/>);
    }
    expect(playback[0].disconnect).toHaveBeenCalledOnce();
  });

  it('ignores unknown, recovery and disabled alert types and respects delay',()=>{
    expect(alertKind({...unknown,alert_eligible:true},alertDefaults)).toBeNull();
    expect(alertKind(distracted,{...alertDefaults,delay:2})).toBeNull();
    expect(alertKind({...distracted,state_duration_ms:2000},{...alertDefaults,delay:2})).toBe('DISTRACTED');
    expect(alertKind(drowsy,{...alertDefaults,drowsiness:false})).toBeNull();
    expect(alertKind({...distracted,attention_reason_code:'RECOVERY_PENDING'},alertDefaults)).toBeNull();
  });
});
