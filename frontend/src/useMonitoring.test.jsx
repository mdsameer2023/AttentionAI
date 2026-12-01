import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import {renderHook,act,cleanup} from '@testing-library/react';
import {useMonitoring,frameSize,previewDirection,captureDelay} from './useMonitoring';

const mocks=vi.hoisted(()=>({sockets:[]}));
vi.mock('socket.io-client',()=>({io:vi.fn(()=>{
 const s={handlers:{},connected:false,frames:[],on:vi.fn(function(name,fn){this.handlers[name]=fn;return this}),timeout(){return this},emit:vi.fn(function(name,data,ack){if(name==='monitoring:frame')this.frames.push({data,ack});else if(ack)ack(null,name==='monitoring:calibration-cancel'?{ok:true,calibration:{status:data.timed_out?'failed':'cancelled',progress:0,message:'Calibration ended'}}:{ok:true});return this}),connect(){this.connected=true;this.handlers.connect?.()},disconnect:vi.fn(function(){this.connected=false;this.handlers.disconnect?.()}),removeAllListeners(){this.handlers={}}};mocks.sockets.push(s);return s;
})}));
const settings={fps:10,resolution:640,mirror:true,ear_threshold:.21};
let streams,media,notify;
function makeStream(){const track={stop:vi.fn(),onended:null};return {track,getTracks:()=>[track],getVideoTracks:()=>[track]}}
function mount(){const hook=renderHook(()=>useMonitoring(settings,notify));hook.result.current.video.current={srcObject:null,videoWidth:1280,videoHeight:720,readyState:0,currentTime:1,play:vi.fn(async()=>{})};return hook}
beforeEach(()=>{
 vi.useFakeTimers({toFake:['setTimeout','clearTimeout','setInterval','clearInterval','Date','performance']});mocks.sockets.length=0;streams=[];notify=vi.fn();
 vi.stubGlobal('localStorage',{getItem:()=>null,setItem:vi.fn()});
 Object.defineProperty(window,'isSecureContext',{configurable:true,value:true});
 media={getUserMedia:vi.fn(async()=>{const s=makeStream();streams.push(s);return s}),enumerateDevices:vi.fn(async()=>[{kind:'videoinput',deviceId:'a',label:'Camera A'},{kind:'videoinput',deviceId:'b',label:'Camera B'}]),addEventListener:vi.fn(),removeEventListener:vi.fn()};
 Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:media});
 vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({clearRect:vi.fn(),drawImage:vi.fn(),beginPath:vi.fn(),arc:vi.fn(),fill:vi.fn(),strokeRect:vi.fn()});
 vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(function(cb){cb(new Blob(['frame']))});
 vi.stubGlobal('FileReader',class{readAsDataURL(){this.result='data:image/jpeg;base64,/9j/';this.onload()}});
});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals()});

describe('Phase 2 camera lifecycle',()=>{
 it('starts only on explicit action and releases tracks on stop',async()=>{const h=mount();expect(media.getUserMedia).not.toHaveBeenCalled();await act(async()=>{await h.result.current.startCamera()});expect(h.result.current.camera).toBe(true);expect(h.result.current.status).toBe('active');expect(h.result.current.aspect).toBeCloseTo(16/9);act(()=>h.result.current.stopCamera());expect(streams[0].track.stop).toHaveBeenCalledOnce();expect(h.result.current.camera).toBe(false);expect(mocks.sockets[0].disconnect).toHaveBeenCalled()});
 it('cleans up on unmount and removes device listeners',async()=>{const h=mount();await act(async()=>h.result.current.startCamera());h.unmount();expect(streams[0].track.stop).toHaveBeenCalledOnce();expect(media.removeEventListener).toHaveBeenCalledWith('devicechange',expect.any(Function))});
 it('stops a stream arriving after unmount',async()=>{let resolve;media.getUserMedia.mockImplementation(()=>new Promise(r=>{resolve=r}));const h=mount();let start;act(()=>{start=h.result.current.startCamera()});h.unmount();const s=makeStream();await act(async()=>{resolve(s);await start});expect(s.track.stop).toHaveBeenCalledOnce();expect(mocks.sockets).toHaveLength(0)});
 it('shows permission denial and insecure-context errors',async()=>{media.getUserMedia.mockRejectedValue({name:'NotAllowedError'});const h=mount();await act(async()=>h.result.current.startCamera());expect(h.result.current.error).toContain('permission was denied');Object.defineProperty(window,'isSecureContext',{configurable:true,value:false});await act(async()=>h.result.current.startCamera());expect(h.result.current.error).toContain('HTTPS or localhost')});
 it('switches camera and stops the previous tracks',async()=>{const h=mount();await act(async()=>h.result.current.startCamera());await act(async()=>h.result.current.switchCamera('b'));expect(streams[0].track.stop).toHaveBeenCalledOnce();expect(streams).toHaveLength(2);expect(media.getUserMedia.mock.calls[1][0].video.deviceId.exact).toBe('b');expect(h.result.current.camera).toBe(true)});
 it('clears stale metrics on disconnect and restarts after reconnect',async()=>{const h=mount();await act(async()=>h.result.current.startCamera());const s=mocks.sockets[0];act(()=>s.handlers['monitoring:result']({face_count:1,eye_state:'OPEN',message:'Face detected',timestamp:1000}));expect(h.result.current.result.eye_state).toBe('OPEN');act(()=>s.disconnect());expect(h.result.current.result).toBeNull();expect(h.result.current.status).toBe('disconnected');act(()=>s.connect());expect(h.result.current.status).toBe('active')});
 it('handles camera hardware disconnection',async()=>{const h=mount();await act(async()=>h.result.current.startCamera());act(()=>streams[0].track.onended());expect(h.result.current.camera).toBe(false);expect(h.result.current.error).toContain('Camera disconnected')});
 it('keeps only one frame outstanding and stops after acknowledgement timeout',async()=>{const h=mount();await act(async()=>h.result.current.startCamera());h.result.current.video.current.readyState=2;const s=mocks.sockets[0];await act(async()=>vi.advanceTimersByTimeAsync(1000));expect(s.frames).toHaveLength(1);h.result.current.video.current.currentTime=2;await act(async()=>vi.advanceTimersByTimeAsync(1000));expect(s.frames).toHaveLength(1);act(()=>s.frames[0].ack(new Error('timeout')));await act(async()=>vi.advanceTimersByTimeAsync(1000));expect(s.frames).toHaveLength(1);expect(h.result.current.error).toContain('timed out')});
 it('resumes frame capture only after acknowledgement',async()=>{const h=mount();await act(async()=>h.result.current.startCamera());h.result.current.video.current.readyState=2;const s=mocks.sockets[0];await act(async()=>vi.advanceTimersByTimeAsync(200));h.result.current.video.current.currentTime=2;act(()=>s.frames[0].ack(null,{ok:true}));await act(async()=>vi.advanceTimersByTimeAsync(300));expect(s.frames).toHaveLength(2);expect(s.frames[1].data.frame_id).toBe(1)});
 it('maintains aspect ratio and compensates preview directions',()=>{expect(frameSize(1920,1080)).toEqual({width:640,height:360});expect(frameSize(480,640)).toEqual({width:480,height:640});expect(previewDirection('LEFT',true)).toBe('RIGHT');expect(previewDirection('UP',true)).toBe('UP')});
});
it('ignores a late frame acknowledgement from the previous connection',async()=>{const h=mount();await act(async()=>h.result.current.startCamera());h.result.current.video.current.readyState=2;const s=mocks.sockets[0];await act(async()=>vi.advanceTimersByTimeAsync(200));const oldAck=s.frames[0].ack;act(()=>{s.disconnect();s.connect()});expect(h.result.current.status).toBe('active');act(()=>oldAck(new Error('old connection timeout')));expect(h.result.current.status).toBe('active');expect(h.result.current.error).toBe('')});

it('cancels calibration and supports retry with a no-frame watchdog',async()=>{
 const h=mount();await act(async()=>h.result.current.startCamera());const s=mocks.sockets[0];
 act(()=>s.handlers['monitoring:result']({face_count:1,message:'Face detected',calibration:{status:'idle'}}));
 act(()=>h.result.current.calibrate());expect(h.result.current.result.calibration.status).toBe('collecting');
 act(()=>h.result.current.cancelCalibration());expect(h.result.current.result.calibration.status).toBe('cancelled');
 act(()=>h.result.current.calibrate());await act(async()=>vi.advanceTimersByTimeAsync(13001));
 expect(h.result.current.result.calibration.status).toBe('failed');
 expect(s.emit).toHaveBeenCalledWith('monitoring:calibration-cancel',{timed_out:true},expect.any(Function));
});
it('clears the calibration watchdog on stop',async()=>{
 const h=mount();await act(async()=>h.result.current.startCamera());const s=mocks.sockets[0];
 act(()=>h.result.current.calibrate());act(()=>h.result.current.stopCamera());
 await act(async()=>vi.advanceTimersByTimeAsync(14000));
 expect(s.emit.mock.calls.filter(c=>c[0]==='monitoring:calibration-cancel')).toHaveLength(0);
});

it('subtracts processing time from the target interval instead of adding idle latency',()=>{
 expect(captureDelay(10,200)).toBe(10);
 expect(captureDelay(10,40)).toBe(60);
 expect(captureDelay(30,0)).toBeCloseTo(1000/15);
});
it('records frame stage timings without retaining image data',async()=>{
 const h=mount();await act(async()=>h.result.current.startCamera());h.result.current.video.current.readyState=2;
 await act(async()=>vi.advanceTimersByTimeAsync(200));const s=mocks.sockets[0];
 act(()=>s.frames[0].ack(null,{ok:true,processing_ms:30}));
 expect(h.result.current.timing.current.backend_ms).toBe(30);
 expect(h.result.current.timing.current).not.toHaveProperty('image');
});

it('measures calibration duration and preserves last error for diagnostics',async()=>{
 const h=mount();await act(async()=>h.result.current.startCamera());const s=mocks.sockets[0];
 act(()=>s.handlers['monitoring:result']({message:'Face detected',calibration:{status:'idle'}}));
 act(()=>h.result.current.calibrate());await act(async()=>vi.advanceTimersByTimeAsync(5600));
 act(()=>s.handlers['monitoring:result']({message:'Face detected',calibration:{status:'success'}}));
 expect(h.result.current.calibrationDuration.current).toBe(5600);expect(h.result.current.backendConnected).toBe(true);
 act(()=>s.handlers['monitoring:error']({code:'PROCESSING_FAILED',message:'Test processing error'}));
 expect(h.result.current.lastError.current).toBe('Test processing error');
});

it('clears stale timing data when the socket disconnects',async()=>{
 const h=mount();await act(async()=>h.result.current.startCamera());
 h.result.current.timing.current={roundtrip_ms:123};h.result.current.calibrationDuration.current=5000;
 act(()=>mocks.sockets[0].disconnect());
 expect(h.result.current.timing.current).toBeNull();expect(h.result.current.calibrationDuration.current).toBeNull();expect(h.result.current.backendConnected).toBe(false);
});

it('clears classification when fresh camera results stop arriving', async()=>{
 const h=mount();await act(async()=>h.result.current.startCamera());const socket=mocks.sockets[0];
 act(()=>socket.handlers['monitoring:result']({
  frame_id:42,timestamp:1700000000123,classifier_version:'phase3-v1',attention_state:'FOCUSED',
  attention_evidence_quality:'SUFFICIENT',attention_reason_code:'STABLE_NEUTRAL',
  attention_evidence:{face_valid:true},state_duration_ms:1200,
 }));
 expect(h.result.current.result.attention_state).toBe('FOCUSED');
 await act(async()=>vi.advanceTimersByTimeAsync(1501));
 expect(h.result.current.result).toMatchObject({
  frame_id:42,timestamp:1700000000123,attention_state:'UNKNOWN',
  attention_evidence_quality:'INSUFFICIENT',attention_reason_code:'SIGNAL_GAP',
  attention_evidence:null,state_duration_ms:null,
 });
});

it('runs a monotonic detection timer independently of the camera and resets on reconnect and stop',async()=>{
 const h=mount();await act(async()=>h.result.current.startCamera());const socket=mocks.sockets[0];
 await act(async()=>vi.advanceTimersByTimeAsync(2500));
 expect(h.result.current.sessionElapsed).toBeCloseTo(2.5);
 act(()=>socket.disconnect());
 expect(h.result.current.sessionElapsed).toBe(0);
 expect(h.result.current.elapsed).toBeGreaterThanOrEqual(2);
 act(()=>socket.connect());
 await act(async()=>vi.advanceTimersByTimeAsync(1000));
 expect(h.result.current.sessionElapsed).toBeCloseTo(1);
 expect(h.result.current.elapsed).toBeGreaterThanOrEqual(3);
 act(()=>h.result.current.stopCamera());
 expect(h.result.current.sessionElapsed).toBe(0);
});

it('rejects out-of-order live results and stops counting while observations are stale',async()=>{
 const h=mount();await act(async()=>h.result.current.startCamera());const socket=mocks.sockets[0];
 const live={frame_id:3,classifier_version:'phase3-v1',attention_state:'FOCUSED',
  score_available:true,estimated_attention_score:82,streak_active:true,current_focus_streak_ms:1800,
  longest_focus_streak_ms:1800,focused_time_ms:1800,alert_eligible:false};
 act(()=>socket.handlers['monitoring:result'](live));
 act(()=>socket.handlers['monitoring:result']({...live,frame_id:2,current_focus_streak_ms:500}));
 expect(h.result.current.result.current_focus_streak_ms).toBe(1800);
 await act(async()=>vi.advanceTimersByTimeAsync(1501));
 expect(h.result.current.result).toMatchObject({score_available:false,estimated_attention_score:null,
  streak_active:false,current_focus_streak_ms:0,longest_focus_streak_ms:1800,focused_time_ms:1800});
});
