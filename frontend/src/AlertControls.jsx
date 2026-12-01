import React, {useEffect,useRef,useState} from 'react';
import {Volume2,VolumeX} from 'lucide-react';
import {AlertAudio,alertDefaults,alertKind,readAlertPreferences,saveAlertPreferences,validateAlertPreferences} from './alertAudio';

export default function AlertControls({active,result}) {
  const [preferences,setPreferences] = useState(readAlertPreferences);
  const [enabled,setEnabled] = useState(false);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [hidden,setHidden] = useState(() => document.hidden);
  const audio = useRef(null);
  const unlockRequest = useRef(0);
  const episode = useRef(null);
  const lastPlayed = useRef(-Infinity);

  useEffect(() => {
    const player = new AlertAudio();
    audio.current = player;
    const visibility = () => {
      if (document.hidden) player.stop();
      setHidden(document.hidden);
    };
    document.addEventListener('visibilitychange',visibility);
    return () => {
      document.removeEventListener('visibilitychange',visibility);
      unlockRequest.current++;
      player.close();
    };
  }, []);
  useEffect(() => saveAlertPreferences(preferences), [preferences]);
  useEffect(() => {
    if (!active || hidden || result?.calibration?.status === 'collecting' ||
        result?.attention_reason_code === 'SIGNAL_GAP') {
      audio.current?.stop();
      episode.current = null;
    }
  }, [active,hidden,result?.calibration?.status,result?.attention_reason_code]);

  useEffect(() => {
    if (!active || hidden || result?.calibration?.status === 'collecting') return;
    const state = result?.attention_state;
    if (state !== episode.current) episode.current = null;
    if (!enabled || preferences.muted || !preferences.volume || episode.current) return;
    const kind = alertKind(result,preferences);
    const now = performance.now();
    if (!kind || now - lastPlayed.current < preferences.cooldown * 1000) return;
    if (play(kind)) {
      episode.current = state;
      lastPlayed.current = now;
    }
  }, [active,hidden,result,enabled,preferences]);

  function play(kind) {
    try {
      if (audio.current.play(kind,preferences.volume)) {
        setMessage(kind === 'TEST' ? 'Test sound started.' : `${kind === 'DROWSY' ? 'Drowsiness' : 'Distraction'} alert started.`);
        return true;
      }
      if (audio.current.context?.state === 'running') return false;
    } catch { /* Leave audio disabled if playback fails. */ }
    setEnabled(false);
    setMessage('Audio could not start. Enable audio alerts again.');
    return false;
  }

  function update(patch) {
    const next = validateAlertPreferences({...preferences,...patch});
    if (next.muted || next.volume === 0) audio.current.stop();
    setPreferences(next);
  }

  async function toggle() {
    if (enabled) {
      audio.current.stop();
      setEnabled(false);
      setMessage('');
      return;
    }
    const request = ++unlockRequest.current;
    setBusy(true);
    try {
      await audio.current.unlock();
      if (request !== unlockRequest.current) return;
      // Enabling during an existing warning should not play that warning.
      episode.current = result?.attention_state ?? null;
      setEnabled(true);
      setMessage('');
    } catch {
      if (request === unlockRequest.current) setMessage('Browser audio is blocked or unavailable.');
    } finally {
      if (request === unlockRequest.current) setBusy(false);
    }
  }

  return <section className="card phase4-alerts" aria-labelledby="monitor-alerts">
    <div className="card-heading"><div><h2 id="monitor-alerts">Smart audio alerts</h2>
      <p>{!enabled ? 'Audio disabled' : preferences.muted || !preferences.volume ? 'Audio muted' : 'Audio enabled for this page'}</p></div>
      <button type="button" className="button secondary small" onClick={()=>update({muted:!preferences.muted})}
        aria-pressed={preferences.muted} aria-label="Mute audio alerts">
        {preferences.muted ? <VolumeX size={16}/> : <Volume2 size={16}/>}
        {preferences.muted ? 'Unmute' : 'Mute'}
      </button>
    </div>
    <div className="phase4-alert-actions">
      <button type="button" className="button small" disabled={busy} onClick={toggle}>
        {enabled ? 'Disable Audio Alerts' : 'Enable Audio Alerts'}
      </button>
      <button type="button" className="button secondary small" onClick={()=>play('TEST')}
        disabled={!enabled || preferences.muted || !preferences.volume || hidden}>Test sound</button>
    </div>
    <p className="phase4-audio-message muted" aria-live="polite">{message}</p>
    <details>
      <summary>Alert settings</summary>
      <div className="phase4-alert-settings">
        <label>Alert volume ({Math.round(preferences.volume*100)}%)
          <input type="range" aria-label="Alert volume" min="0" max="1" step=".05" value={preferences.volume}
            onChange={e=>update({volume:Number(e.target.value)})}/>
        </label>
        <label><input type="checkbox" checked={preferences.distraction}
          onChange={e=>update({distraction:e.target.checked})}/> Distraction alert</label>
        <label><input type="checkbox" checked={preferences.drowsiness}
          onChange={e=>update({drowsiness:e.target.checked})}/> Drowsiness alert</label>
        <label>Cooldown (seconds)<input type="number" min="5" max="120" value={preferences.cooldown}
          onChange={e=>update({cooldown:Number(e.target.value)})}/></label>
        <label>Distraction delay (seconds)<input type="number" min="0" max="10" value={preferences.delay}
          onChange={e=>update({delay:Number(e.target.value)})}/></label>
        <button type="button" className="button secondary small" onClick={()=>{audio.current.stop();setPreferences(alertDefaults)}}>
          Restore alert defaults
        </button>
      </div>
    </details>
  </section>;
}
