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
  // iOS Safari moves AudioContext to 'interrupted' after calls, Siri, or backgrounding
  const state = audioCtx.state as AudioContextState | 'interrupted';
  if (state === 'suspended' || state === 'interrupted') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  gainPeak: number,
  type: OscillatorType = 'sine',
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export type GameSoundKind = 'move' | 'reveal' | 'win' | 'lose' | 'draw' | 'reaction' | 'error';

export function playGameSound(kind: GameSoundKind, enabled: boolean): void {
  if (!enabled) return;
  const ctx = getSharedAudioContext();
  if (!ctx) return;

  try {
    if (kind === 'move') {
      playTone(ctx, 520, 0, 0.075, 0.06, 'triangle');
    } else if (kind === 'reveal') {
      playTone(ctx, 440, 0, 0.07, 0.05, 'sine');
      playTone(ctx, 587, 0.06, 0.08, 0.05, 'sine');
    } else if (kind === 'reaction') {
      playTone(ctx, 660, 0, 0.06, 0.045, 'sine');
      playTone(ctx, 880, 0.055, 0.08, 0.045, 'sine');
    } else if (kind === 'error') {
      playTone(ctx, 210, 0, 0.11, 0.06, 'sawtooth');
    } else if (kind === 'draw') {
      playTone(ctx, 440, 0, 0.12, 0.055, 'triangle');
      playTone(ctx, 440, 0.13, 0.16, 0.05, 'triangle');
    } else if (kind === 'win') {
      playTone(ctx, 523.25, 0, 0.14, 0.07, 'triangle');
      playTone(ctx, 659.25, 0.1, 0.14, 0.07, 'triangle');
      playTone(ctx, 783.99, 0.2, 0.22, 0.08, 'triangle');
      playTone(ctx, 1046.5, 0.32, 0.28, 0.08, 'sine');
    } else if (kind === 'lose') {
      playTone(ctx, 392, 0, 0.15, 0.06, 'triangle');
      playTone(ctx, 349.23, 0.13, 0.16, 0.06, 'triangle');
      playTone(ctx, 293.66, 0.27, 0.28, 0.06, 'sine');
    }
  } catch {
    // ignore WebAudio errors
  }
}
