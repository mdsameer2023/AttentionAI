import {readPreference,writePreference} from './browserPreferences';

export const alertDefaults = {
  muted: false, volume: 0.25, distraction: true, drowsiness: true, cooldown: 20, delay: 0,
};
const preferenceKey = 'attentionai.alerts.v1';
const numeric = (value, min, max, fallback) =>
  Number.isFinite(value) && value >= min && value <= max ? value : fallback;

export function validateAlertPreferences(value) {
  return {
    muted: typeof value?.muted === 'boolean' ? value.muted : alertDefaults.muted,
    volume: numeric(value?.volume, 0, 1, alertDefaults.volume),
    distraction: typeof value?.distraction === 'boolean' ? value.distraction : alertDefaults.distraction,
    drowsiness: typeof value?.drowsiness === 'boolean' ? value.drowsiness : alertDefaults.drowsiness,
    cooldown: numeric(value?.cooldown, 5, 120, alertDefaults.cooldown),
    delay: numeric(value?.delay, 0, 10, alertDefaults.delay),
  };
}

export function readAlertPreferences() {
  try { return validateAlertPreferences(JSON.parse(readPreference(preferenceKey))); }
  catch { return alertDefaults; }
}

export function saveAlertPreferences(preferences) {
  writePreference(preferenceKey, JSON.stringify(validateAlertPreferences(preferences)));
}

export function alertKind(result, preferences) {
  if (!result?.alert_eligible || result.attention_evidence_quality !== 'SUFFICIENT') return null;
  if (result.attention_state === 'DROWSY' && result.attention_reason_code === 'SUSTAINED_CLOSURE' &&
      preferences.drowsiness) return 'DROWSY';
  if (result.attention_state === 'DISTRACTED' && preferences.distraction &&
      ['SUSTAINED_GAZE', 'SUSTAINED_HEAD'].includes(result.attention_reason_code) &&
      Number.isFinite(result.state_duration_ms) && result.state_duration_ms >= preferences.delay * 1000) {
    return 'DISTRACTED';
  }
  return null;
}

export class AlertAudio {
  context = null;
  nodes = null;

  async unlock() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) throw new Error('Audio is unavailable in this browser.');
    this.context ??= new Context();
    if (this.context.state !== 'running') await this.context.resume();
    if (this.context.state !== 'running') throw new Error('Browser audio is blocked.');
  }

  play(kind, volume) {
    const context = this.context;
    if (!context || context.state !== 'running' || !volume || this.nodes) return false;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime;
    const length = kind === 'DROWSY' ? .48 : .28;
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(kind === 'DROWSY' ? 660 : 440, start);
    oscillator.frequency.setValueAtTime(kind === 'DROWSY' ? 880 : 550, start + length / 2);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume * .23, start + .025);
    gain.gain.linearRampToValueAtTime(0, start + length);
    this.nodes = {oscillator, gain};
    oscillator.onended = () => this.stop();
    try {
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + length);
      return true;
    } catch (error) {
      this.stop();
      throw error;
    }
  }

  stop() {
    if (!this.nodes) return;
    const {oscillator, gain} = this.nodes;
    this.nodes = null;
    oscillator.onended = null;
    try { oscillator.stop(); } catch { /* The oscillator may already have ended. */ }
    oscillator.disconnect();
    gain.disconnect();
  }

  close() {
    this.stop();
    const context = this.context;
    this.context = null;
    if (context && context.state !== 'closed') void context.close().catch(() => {});
  }
}
