/**
 * Единый WebAudio-синтезатор и хранение настройки звука (`tv-games-sound`) для всех 4 мини-игр.
 * Сохраняет обратную совместимость со старыми ключами Морского боя и УНО.
 */
const SOUND_STORAGE_KEY = 'tv-games-sound';
const LEGACY_KEYS = ['tv-battleship-sound', 'tv_uno_sound_v1'] as const;

export function readGameSoundEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(SOUND_STORAGE_KEY);
    if (raw !== null) return raw !== '0';
    for (const key of LEGACY_KEYS) {
      const legacy = window.localStorage.getItem(key);
      if (legacy !== null) return legacy !== '0';
    }
    return true;
  } catch {
    return true;
  }
}

export function saveGameSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, enabled ? '1' : '0');
    for (const key of LEGACY_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}

let audioCtx: AudioContext | null = null;

export function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (audioCtx && audioCtx.state === 'closed') {
    audioCtx = null;
  }
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  // iOS Safari moves AudioContext to 'interrupted' after calls, Siri, or backgrounding.
  // Trigger resume() and skip scheduling while suspended so sounds never burst later on unlock.
  const state = audioCtx.state as AudioContextState | 'interrupted';
  if (state === 'suspended' || state === 'interrupted') {
    void audioCtx.resume().catch(() => {});
    return null;
  }
  if (state !== 'running') {
    return null;
  }
  return audioCtx;
}

export interface PlayToneOptions {
  freq: number;
  endFreq?: number;
  startTime?: number;
  startOffset?: number;
  duration: number;
  gainPeak: number;
  type?: OscillatorType;
  attackSec?: number;
  attackRamp?: 'exponential' | 'linear';
}

export function playTone(ctx: AudioContext, options: PlayToneOptions): void {
  if (ctx.state !== 'running') return;
  try {
    const {
      freq,
      endFreq = freq,
      startOffset = 0,
      startTime = ctx.currentTime + startOffset,
      duration,
      gainPeak,
      type = 'sine',
      attackSec = 0.012,
      attackRamp = 'exponential',
    } = options;
    const safeFreq = Math.max(20, freq);
    const safeEndFreq = Math.max(20, endFreq);
    const safeDuration = Math.max(0.02, duration);
    const safeAttack = Math.min(Math.max(0.002, attackSec), safeDuration * 0.5);
    const safePeak = Math.max(0.0002, gainPeak);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(safeFreq, startTime);
    if (safeEndFreq !== safeFreq) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(40, safeEndFreq),
        startTime + safeDuration,
      );
    }
    gain.gain.setValueAtTime(0.0001, startTime);
    if (attackRamp === 'linear') {
      gain.gain.linearRampToValueAtTime(safePeak, startTime + safeAttack);
    } else {
      gain.gain.exponentialRampToValueAtTime(safePeak, startTime + safeAttack);
    }
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDuration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + safeDuration + 0.02);
  } catch {
    // ignore WebAudio scheduling errors (e.g. closed/interrupted context)
  }
}

export type GameSoundKind = 'move' | 'reveal' | 'win' | 'lose' | 'draw' | 'reaction' | 'error';

export function playGameSound(kind: GameSoundKind, enabled: boolean): void {
  if (!enabled) return;
  const ctx = getSharedAudioContext();
  if (!ctx) return;

  try {
    if (kind === 'move') {
      playTone(ctx, { freq: 520, duration: 0.075, gainPeak: 0.06, type: 'triangle' });
    } else if (kind === 'reveal') {
      playTone(ctx, { freq: 440, duration: 0.07, gainPeak: 0.05 });
      playTone(ctx, { freq: 587, startOffset: 0.06, duration: 0.08, gainPeak: 0.05 });
    } else if (kind === 'reaction') {
      playTone(ctx, { freq: 660, duration: 0.06, gainPeak: 0.045 });
      playTone(ctx, { freq: 880, startOffset: 0.055, duration: 0.08, gainPeak: 0.045 });
    } else if (kind === 'error') {
      playTone(ctx, { freq: 210, duration: 0.11, gainPeak: 0.06, type: 'sawtooth' });
    } else if (kind === 'draw') {
      playTone(ctx, { freq: 440, duration: 0.12, gainPeak: 0.055, type: 'triangle' });
      playTone(ctx, {
        freq: 440,
        startOffset: 0.13,
        duration: 0.16,
        gainPeak: 0.05,
        type: 'triangle',
      });
    } else if (kind === 'win') {
      playTone(ctx, { freq: 523.25, duration: 0.14, gainPeak: 0.07, type: 'triangle' });
      playTone(ctx, {
        freq: 659.25,
        startOffset: 0.1,
        duration: 0.14,
        gainPeak: 0.07,
        type: 'triangle',
      });
      playTone(ctx, {
        freq: 783.99,
        startOffset: 0.2,
        duration: 0.22,
        gainPeak: 0.08,
        type: 'triangle',
      });
      playTone(ctx, { freq: 1046.5, startOffset: 0.32, duration: 0.28, gainPeak: 0.08 });
    } else if (kind === 'lose') {
      playTone(ctx, { freq: 392, duration: 0.15, gainPeak: 0.06, type: 'triangle' });
      playTone(ctx, {
        freq: 349.23,
        startOffset: 0.13,
        duration: 0.16,
        gainPeak: 0.06,
        type: 'triangle',
      });
      playTone(ctx, { freq: 293.66, startOffset: 0.27, duration: 0.28, gainPeak: 0.06 });
    }
  } catch {
    // ignore WebAudio errors
  }
}
