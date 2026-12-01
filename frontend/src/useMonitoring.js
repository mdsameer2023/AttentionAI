import {useEffect,useRef,useState} from 'react';
import {io} from 'socket.io-client';
import {BASE} from './api';
import {readCameraPreferences,resolutionFor} from './browserPreferences';

export const cameraError=e=>({NotAllowedError:'Camera permission was denied. Allow camera access in the browser site settings.',NotFoundError:'No camera was found. Connect a webcam and try again.',NotReadableError:'Your camera is busy. Close other apps using it and try again.',OverconstrainedError:'This camera is unavailable. Choose another camera or Default camera.',AbortError:'Camera startup was interrupted. Try again.'}[e.name]||e.message||'Unable to start camera.');
export const previewDirection=(direction,mirror)=>mirror?({LEFT:'RIGHT',RIGHT:'LEFT'}[direction]||direction):direction;
export function frameSize(width,height,max=640){const scale=Math.min(1,max/Math.max(width,height));return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))}}
export function captureDelay(fps,elapsed=0){return Math.max(10,1000/Math.min(15,Math.max(1,fps||10))-elapsed)}
const OPTIONS={ear_threshold:.21,gaze_horizontal:.18,gaze_vertical:.25,head_turn:22,head_tilt:20};

function withoutFreshAttention(result) {
 return {...result,attention_state:'UNKNOWN',attention_evidence_quality:'INSUFFICIENT',
  attention_reason_code:'SIGNAL_GAP',attention_reason:'Waiting for fresh camera observations.',
  state_duration_ms:null,attention_evidence:null,estimated_attention_score:null,score_available:false,score_unavailable_reason:'SIGNAL_GAP',
  active_state:'UNKNOWN',streak_active:false,current_focus_streak_ms:0,alert_eligible:false};
}

export function useMonitoring(settings,notify){
 const video=useRef(null),canvas=useRef(null),stream=useRef(null),socket=useRef(null),timer=useRef(null),calTimer=useRef(null),attentionTimer=useRef(null),alive=useRef(false),generation=useRef(0),pendingRef=useRef(false),settingsRef=useRef(settings),notifyRef=useRef(notify),optionsRef=useRef(OPTIONS),started=useRef(0),timing=useRef(null),lastError=useRef(null),calibrationStarted=useRef(null),calibrationDuration=useRef(null),detectionStarted=useRef(null),removeVisibility=useRef(null);
 const [camera,setCamera]=useState(false),[status,setStatus]=useState('idle'),[result,setResult]=useState(null),[error,setError]=useState(''),[devices,setDevices]=useState([]),[device,setDevice]=useState(''),[pending,setPending]=useState(false),[overlay,setOverlay]=useState(settings.overlay??true),[mirror,setMirror]=useState(settings.mirror??true),[aspect,setAspect]=useState(4/3),[elapsed,setElapsed]=useState(0),[events,setEvents]=useState([]),[options,setOptions]=useState({...OPTIONS,ear_threshold:settings.ear_threshold??.21});
 const [savedSessionId,setSavedSessionId]=useState(null);
 const [sessionElapsed,setSessionElapsed]=useState(0),[sessionStartedAt,setSessionStartedAt]=useState(null);
 useEffect(()=>{setOverlay(settings.overlay??true)},[settings.overlay]);
 useEffect(()=>{setMirror(settings.mirror??true)},[settings.mirror]);
 useEffect(()=>{setOptions(previous=>({...previous,ear_threshold:settings.ear_threshold??.21}))},[settings.ear_threshold]);
 settingsRef.current=settings;notifyRef.current=notify;optionsRef.current=options;
 const report=message=>{if(alive.current){lastError.current=message;setError(message);notifyRef.current(message)}};
 const clearOverlay=()=>{const c=canvas.current;c?.getContext('2d')?.clearRect(0,0,c.width,c.height)};
 function closeSocket(interrupted=false){removeVisibility.current?.();removeVisibility.current=null;clearTimeout(attentionTimer.current);timing.current=null;calibrationStarted.current=null;calibrationDuration.current=null;clearTimeout(calTimer.current);clearTimeout(timer.current);timer.current=null;const sock=socket.current;socket.current=null;if(sock){if(sock.connected)sock.emit('monitoring:stop',interrupted?{interrupted:true}:{});sock.removeAllListeners();sock.disconnect()}}
 function release(interrupted=false){generation.current++;closeSocket(interrupted);stream.current?.getTracks().forEach(track=>{track.onended=null;track.stop()});stream.current=null;if(video.current)video.current.srcObject=null;clearOverlay();pendingRef.current=false}
 function stopCamera(interrupted=false){release(interrupted===true);setCamera(false);setPending(false);setStatus('stopped');setResult(null);setElapsed(0);resetSession();setEvents([])}
 async function enumerate(){try{const list=await navigator.mediaDevices?.enumerateDevices?.();if(alive.current&&list)setDevices(list.filter(d=>d.kind==='videoinput'))}catch{/* Camera can still use its default device. */}}
 useEffect(()=>{alive.current=true;enumerate();const media=navigator.mediaDevices;media?.addEventListener?.('devicechange',enumerate);return()=>{alive.current=false;media?.removeEventListener?.('devicechange',enumerate);release()}},[]);
 function resetSession(){setSavedSessionId(null);detectionStarted.current=null;setSessionElapsed(0);setSessionStartedAt(null)}
 useEffect(()=>{
  if(status!=='active'||detectionStarted.current===null)return;
  const tick=()=>setSessionElapsed(Math.max(0,performance.now()-detectionStarted.current)/1000);
  const clock=setInterval(tick,250);
  document.addEventListener('visibilitychange',tick);
  return()=>{clearInterval(clock);document.removeEventListener('visibilitychange',tick)};
 },[status,sessionStartedAt]);
 useEffect(()=>{if(!camera)return;const clock=setInterval(()=>setElapsed((performance.now()-started.current)/1000),1000);return()=>clearInterval(clock)},[camera]);
 useEffect(()=>{
  clearOverlay();const c=canvas.current,v=video.current;if(!overlay||!result||!c||!v)return;
  c.width=v.videoWidth||640;c.height=v.videoHeight||480;const ctx=c.getContext('2d');if(!ctx)return;
  const eyeIds=new Set([33,160,158,133,153,144,362,385,387,263,373,380,468,469,470,471,472,473,474,475,476,477]);
  for(const [i,p] of (result.landmarks||[]).entries()){if(i%3!==0&&!eyeIds.has(i)&&i!==1)continue;ctx.fillStyle=eyeIds.has(i)?'#22d3ee':i===1?'#f59e0b':'#a5a6ff';ctx.beginPath();ctx.arc(p[0]*c.width,p[1]*c.height,eyeIds.has(i)?2:1.2,0,Math.PI*2);ctx.fill()}
  if(result.face_bbox){const [x1,y1,x2,y2]=result.face_bbox;ctx.strokeStyle='#22d3ee';ctx.lineWidth=1;ctx.strokeRect(x1*c.width,y1*c.height,(x2-x1)*c.width,(y2-y1)*c.height)}
 },[result,overlay]);
 function connectDetection(){
  closeSocket();if(!stream.current||!alive.current)return;
  const token=++generation.current;resetSession();setStatus('connecting');setError('');setResult(null);clearOverlay();
  const sock=io(BASE||undefined,{transports:['websocket'],autoConnect:false,reconnection:true,reconnectionAttempts:5});socket.current=sock;
  let frameId=0,lastVideoTime=-1,inflight=false,booting=false,epoch=0,lastResultId=-1,minFrameId=0,sentFrameId=-1,sentCaptureTime=0,visibilityGeneration=0;
  const current=()=>alive.current&&socket.current===sock&&generation.current===token;
  const halt=(message)=>{if(!current())return;clearTimeout(attentionTimer.current);clearTimeout(timer.current);inflight=false;booting=false;resetSession();setStatus('error');setResult(null);clearOverlay();report(message)};
  function schedule(elapsed=0){if(current()&&sock.connected)timer.current=setTimeout(capture,captureDelay(settingsRef.current.fps,elapsed))}
  const visibility=()=>{
   if(!current())return;
   minFrameId=frameId;visibilityGeneration++;
   if(document.hidden){
    clearTimeout(attentionTimer.current);
    setResult(r=>r?withoutFreshAttention(r):null);
   }else if(!booting&&sock.connected&&!inflight){
    clearTimeout(timer.current);schedule();
   }
  };
  document.addEventListener('visibilitychange',visibility);
  removeVisibility.current=()=>document.removeEventListener('visibilitychange',visibility);
  function capture(){
   if(!current()||!sock.connected||detectionStarted.current===null||inflight||document.hidden)return;
   const v=video.current;if(!v||v.readyState<2||!v.videoWidth||v.currentTime===lastVideoTime){schedule();return}
   lastVideoTime=v.currentTime;const captureStarted=performance.now();
   const c=document.createElement('canvas'),size=frameSize(v.videoWidth,v.videoHeight);c.width=size.width;c.height=size.height;
   const ctx=c.getContext('2d');if(!ctx){halt('Canvas capture is unavailable in this browser.');return}
   ctx.drawImage(v,0,0,c.width,c.height);
   // toBlob yields encoding work; there remains only one in-flight frame.
   inflight=true;const requestEpoch=epoch,captureVisibility=visibilityGeneration,sent=performance.now(),captured_at=Date.now(),capture_ms=sent-captureStarted;
   c.toBlob(blob=>{if(!current()||requestEpoch!==epoch)return;if(captureVisibility!==visibilityGeneration||document.hidden){inflight=false;schedule();return}if(!blob){inflight=false;halt('Could not encode camera frame. Retry detection.');return}
    const reader=new FileReader();reader.onerror=()=>{if(!current()||requestEpoch!==epoch)return;inflight=false;halt('Could not read camera frame.')};reader.onload=()=>{if(!current()||requestEpoch!==epoch)return;if(captureVisibility!==visibilityGeneration||document.hidden){inflight=false;schedule();return}const encodedAt=performance.now();
     sentFrameId=frameId++;sentCaptureTime=captureStarted;
     sock.timeout(8000).emit('monitoring:frame',{image:String(reader.result).split(',')[1],frame_id:sentFrameId,captured_at},(err,ack)=>{
      if(!current()||requestEpoch!==epoch)return;inflight=false;
      if(err){halt('Detection timed out. Retry detection or lower the processing rate.');sock.disconnect();return}
      if(!ack?.ok&&!ack?.dropped){halt(ack?.message||'Detection failed. Retry detection.');return}
      const finished=performance.now(),roundtrip=finished-encodedAt;
      timing.current={capture_ms,encoding_ms:encodedAt-sent,roundtrip_ms:roundtrip,backend_ms:ack?.processing_ms??null,transport_overhead_ms:ack?.processing_ms==null?null:Math.max(0,roundtrip-ack.processing_ms),total_ms:finished-captureStarted};
      schedule(finished-captureStarted);
     });};reader.readAsDataURL(blob);
   },'image/jpeg',.65);
  }
  let saveSession=settingsRef.current.saveHistory ?? readCameraPreferences().saveHistory;
  function initialize(){if(!current()||booting)return;const bootEpoch=++epoch;booting=true;setStatus('loading');
   const options={...optionsRef.current,save_session:saveSession};
   saveSession=false;
   sock.timeout(30000).emit('monitoring:start',options,(err,ack)=>{if(!current()||bootEpoch!==epoch)return;booting=false;
    if(err||!ack?.ok){halt(ack?.message||'Model startup timed out. Check the backend and downloaded model.');sock.disconnect();return}
    detectionStarted.current=performance.now();setSessionStartedAt(ack.session_started_at_ms??null);
    setSavedSessionId(ack.session_id??null);setStatus('active');setError('');schedule();
   });
  }
  sock.on('connect',initialize);
  sock.on('disconnect',()=>{if(!current())return;epoch++;clearTimeout(attentionTimer.current);timing.current=null;calibrationStarted.current=null;calibrationDuration.current=null;clearTimeout(calTimer.current);clearTimeout(timer.current);inflight=false;booting=false;resetSession();minFrameId=frameId;setStatus('disconnected');setResult(null);clearOverlay()});
  sock.on('connect_error',()=>{if(current()){setStatus('error');report('Backend unavailable. Start the Python backend on port 5000, then Retry detection.')}});
  sock.on('monitoring:result',data=>{if(!current()||document.hidden)return;
   if(Number.isInteger(data.frame_id)){
    if(data.frame_id<minFrameId||data.frame_id<=lastResultId)return;
    lastResultId=data.frame_id;
   }
   if(data.frame_id===sentFrameId&&performance.now()-sentCaptureTime>1500){
    setResult(r=>r?withoutFreshAttention(r):null);return;
   }
   if(data.calibration?.status!=='collecting'){clearTimeout(calTimer.current);if(calibrationStarted.current!==null){calibrationDuration.current=Math.round(performance.now()-calibrationStarted.current);calibrationStarted.current=null}}setResult(data);
   clearTimeout(attentionTimer.current);
   if(data.classifier_version==='phase3-v1'){
    const resultEpoch=epoch;
    attentionTimer.current=setTimeout(()=>{
     if(!current()||resultEpoch!==epoch)return;
     setResult(r=>r===data?withoutFreshAttention(r):r);
    },1500);
   }
   setEvents(old=>old[0]?.message===data.message?old:[{message:data.message,timestamp:data.timestamp},...old].slice(0,25))});
  sock.on('monitoring:error',data=>{if(!current())return;if(data.code==='CALIBRATION_UNAVAILABLE')report(data.message);else halt(data.message)});
  sock.connect();
 }
 async function startCamera(selected=device){
  if(pendingRef.current)return;release();const token=generation.current;pendingRef.current=true;setPending(true);setError('');setResult(null);setEvents([]);setStatus('connecting');
  try{
   if(!['localhost','127.0.0.1','[::1]'].includes(new URL(BASE||window.location.origin,window.location.origin).hostname))throw new Error('Camera processing requires a local backend. Check the API URL.');
   if(window.isSecureContext===false)throw new Error('Camera access requires HTTPS or localhost.');
   if(!navigator.mediaDevices?.getUserMedia)throw new Error('This browser does not support camera access. Use a current Chrome, Edge or Firefox on localhost/HTTPS.');
   const width={ideal:resolutionFor(settingsRef.current.resolution)};
   let s;
   try {
    s=await navigator.mediaDevices.getUserMedia({video:{width,...(selected?{deviceId:{exact:selected}}:{})},audio:false});
   } catch (error) {
    if(!selected||!['OverconstrainedError','NotFoundError'].includes(error.name)||token!==generation.current)throw error;
    setDevice('');
    s=await navigator.mediaDevices.getUserMedia({video:{width},audio:false});
    if(alive.current&&token===generation.current)notifyRef.current('Selected camera unavailable. Using the default camera.');
   }
   if(!alive.current||token!==generation.current){s.getTracks().forEach(t=>t.stop());return}
   stream.current=s;video.current.srcObject=s;await video.current.play();
   if(!alive.current||token!==generation.current){s.getTracks().forEach(t=>t.stop());return}
   setAspect((video.current.videoWidth||640)/(video.current.videoHeight||480));started.current=performance.now();setElapsed(0);setCamera(true);await enumerate();
   s.getVideoTracks()[0].onended=()=>{if(alive.current){stopCamera(true);report('Camera disconnected. Reconnect it and start the camera again.')}};
   connectDetection();
  }catch(e){if(alive.current&&token===generation.current){release();setCamera(false);setStatus('error');report(cameraError(e))}}
  finally{if(alive.current){pendingRef.current=false;setPending(false)}}
 }
 async function switchCamera(id){setDevice(id);if(camera)await startCamera(id)}
 function cancelCalibration(timedOut=false){
  clearTimeout(calTimer.current);if(calibrationStarted.current!==null){calibrationDuration.current=Math.round(performance.now()-calibrationStarted.current);calibrationStarted.current=null}const sock=socket.current,token=generation.current;if(!sock?.connected)return;
  const local={status:timedOut?'failed':'cancelled',progress:0,message:timedOut?'Calibration timed out: insufficient arriving frames. Retry detection.':'Calibration cancelled. You can retry.'};
  setResult(r=>r?{...r,calibration:local}:r);
  sock.timeout(3000).emit('monitoring:calibration-cancel',{timed_out:timedOut},(err,ack)=>{
   if(!alive.current||socket.current!==sock||token!==generation.current)return;
   if(!err&&ack?.ok&&ack.calibration)setResult(r=>r?{...r,calibration:ack.calibration}:r);
   else {report('Could not confirm cancellation. Restart detection before retrying.');connectDetection()}
  });
 }
 function calibrate(){
  const sock=socket.current,token=generation.current;if(!sock?.connected)return;setError('');
  sock.timeout(3000).emit('monitoring:calibrate',{},(err,ack)=>{
   if(!alive.current||socket.current!==sock||token!==generation.current)return;
   if(err||!ack?.ok)report(ack?.message||'Calibration request timed out. Retry detection.');
   else {calibrationStarted.current=performance.now();calibrationDuration.current=null;setResult(r=>r?{...r,calibration:{status:'collecting',progress:0,message:'Look straight ahead with eyes open. Hold still for 3-12 seconds.'}}:r);clearTimeout(calTimer.current);calTimer.current=setTimeout(()=>cancelCalibration(true),13000)}
  });
 }

 return {video,canvas,timing,lastError,calibrationDuration,backendConnected:socket.current?.connected===true,camera,status,result,error,devices,device,pending,overlay,setOverlay,mirror,setMirror,aspect,saveHistory:settings.saveHistory??true,elapsed,sessionElapsed,sessionStartedAt,savedSessionId,events,options,setOptions,startCamera:()=>startCamera(),stopCamera,switchCamera,retry:connectDetection,calibrate,cancelCalibration};
}
