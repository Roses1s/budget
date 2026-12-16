const SOUND_STORAGE_KEY = 'tv_uno_sound_v1';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) audioCtx = new Ctor();
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function readUnoSoundEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(SOUND_STORAGE_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

export function saveUnoSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore
  }
}

export type UnoSoundKind = 'play' | 'draw' | 'action' | 'uno' | 'win' | 'lose';

export function playUnoSound(kind: UnoSoundKind, enabled: boolean): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const tone = (
    freq: number,
    endFreq: number,
    start: number,
    dur: number,
    gainVal: number,
    type: OscillatorType = 'triangle',
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + dur);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainVal, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  };

  if (kind === 'play') {
    tone(420, 620, now, 0.09, 0.09, 'triangle');
  } else if (kind === 'draw') {
    tone(300, 240, now, 0.08, 0.08, 'sine');
  } else if (kind === 'action') {
    tone(520, 740, now, 0.1, 0.1, 'triangle');
    tone(740, 880, now + 0.08, 0.12, 0.09, 'triangle');
  } else if (kind === 'uno') {
    tone(660, 880, now, 0.1, 0.12, 'square');
    tone(880, 1180, now + 0.09, 0.16, 0.1, 'triangle');
  } else if (kind === 'win') {
    tone(523.25, 523.25, now, 0.11, 0.11);
    tone(659.25, 659.25, now + 0.1, 0.11, 0.11);
    tone(783.99, 783.99, now + 0.2, 0.14, 0.11);
    tone(1046.5, 1046.5, now + 0.32, 0.26, 0.13);
  } else {
    tone(392, 330, now, 0.16, 0.1, 'sine');
    tone(330, 246.94, now + 0.15, 0.25, 0.1, 'sine');
  }
}
