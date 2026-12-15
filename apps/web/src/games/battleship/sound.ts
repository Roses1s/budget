const SOUND_STORAGE_KEY = 'tv-battleship-sound';

export function readSoundEnabled(): boolean {
  try {
    const raw = localStorage.getItem(SOUND_STORAGE_KEY);
    if (raw === '0') return false;
  } catch {
    // ignore storage restrictions
  }
  return true;
}

export function saveSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore
  }
}

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedCtx) {
    try {
      sharedCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function playTone(
  ctx: AudioContext,
  freqStart: number,
  freqEnd: number,
  durationSec: number,
  type: OscillatorType,
  gainPeak: number,
  delaySec = 0,
): void {
  const start = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, start);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), start + durationSec);
  }
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(gainPeak, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + durationSec + 0.02);
}

export function playBattleshipSound(
  kind: 'miss' | 'hit' | 'sunk' | 'win' | 'lose',
  enabled: boolean,
): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (kind === 'miss') {
      // Soft water drop
      playTone(ctx, 320, 170, 0.11, 'sine', 0.07);
    } else if (kind === 'hit') {
      // Crisp impact
      playTone(ctx, 210, 85, 0.14, 'triangle', 0.12);
      playTone(ctx, 540, 380, 0.09, 'sine', 0.06, 0.02);
    } else if (kind === 'sunk') {
      // Heavy double hit + confirmation chime
      playTone(ctx, 180, 65, 0.22, 'sawtooth', 0.08);
      playTone(ctx, 440, 587, 0.14, 'triangle', 0.08, 0.08);
    } else if (kind === 'win') {
      // Uplifting triad
      playTone(ctx, 523.25, 523.25, 0.14, 'triangle', 0.08, 0);
      playTone(ctx, 659.25, 659.25, 0.14, 'triangle', 0.08, 0.11);
      playTone(ctx, 783.99, 783.99, 0.26, 'triangle', 0.09, 0.22);
    } else if (kind === 'lose') {
      // Calm descending pair
      playTone(ctx, 349.23, 311.13, 0.18, 'sine', 0.07, 0);
      playTone(ctx, 293.66, 220, 0.28, 'sine', 0.07, 0.16);
    }
  } catch {
    // Ignore WebAudio playback errors on locked devices
  }
}
