import React from 'react';
import {describe,it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import Diagnostics,{diagnosticsSnapshot,downloadDiagnostics} from './Diagnostics';
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals()});
const monitor={camera:true,status:'active',backendConnected:true,mirror:true,timing:{current:{roundtrip_ms:70,total_ms:80}},calibrationDuration:{current:5600},result:{fps:3.6,processing_ms:45,face_count:1,ear_left:.3,ear_right:.31,ear_average:.305,eye_state:'OPEN',blink_count:2,gaze_direction:'CENTER',head_direction:'FORWARD',yaw:1,pitch:2,roll:3,calibration:{status:'success',progress:100}}};
describe('developer diagnostics',()=>{
 it('is absent by default and collapsed when explicitly enabled',()=>{
  const {rerender}=render(<Diagnostics monitor={monitor}/>);expect(screen.queryByText('Developer diagnostics')).toBeNull();
  rerender(<Diagnostics monitor={monitor} enabled/>);expect(screen.getByText('Developer diagnostics').closest('details').open).toBe(false);
  fireEvent.click(screen.getByText('Developer diagnostics'));expect(screen.getByText('Developer diagnostics').closest('details').open).toBe(true);
 });
 it('exports only allowlisted metrics and sanitizes free text and unexpected values',()=>{
  const secret='SECRET_PERSON_EMAIL_TOKEN';
  const data=diagnosticsSnapshot({...monitor,device:secret,error:secret,lastError:{current:secret},status:secret,result:{...monitor.result,landmarks:[[1,2]],image:secret,face_bbox:[1,2,3,4],timestamp:secret,message:secret,ear_left:secret,gaze_direction:secret,calibration:{status:'success',message:secret}}});
  expect(JSON.stringify(data)).not.toContain(secret);expect(data).not.toHaveProperty('landmarks');expect(data).not.toHaveProperty('device');
  expect(data.eyes.left_ear).toBeNull();expect(data.gaze).toBe('UNKNOWN');expect(data.last_processing_error).toBe('PROCESSING_ERROR');
 });
 it('reports live metrics, duration and missing data honestly',()=>{
  const data=diagnosticsSnapshot(monitor);expect(data.inference_fps).toBe(3.6);expect(data.calibration.duration_ms).toBe(5600);expect(data.frame_timings_ms.roundtrip).toBe(70);
  expect(diagnosticsSnapshot({}).inference_fps).toBeNull();expect(diagnosticsSnapshot({}).backend_connected).toBe(false);
  expect(diagnosticsSnapshot({result:{fps:Infinity}}).inference_fps).toBeNull();
 });
 it('downloads a JSON blob and releases its object URL',()=>{
  vi.useFakeTimers();let saved;
  vi.stubGlobal('Blob',class{constructor(parts,options){saved={parts,options}}});
  vi.stubGlobal('URL',{createObjectURL:vi.fn(()=>'blob:test'),revokeObjectURL:vi.fn()});
  const click=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
  downloadDiagnostics(diagnosticsSnapshot(monitor));expect(click).toHaveBeenCalledOnce();expect(saved.options.type).toBe('application/json');expect(JSON.parse(saved.parts[0]).blink_count).toBe(2);
  vi.advanceTimersByTime(1000);expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');vi.useRealTimers();
 });
});
