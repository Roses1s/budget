import { getSharedAudioContext, readGameSoundEnabled, saveGameSoundEnabled } from '../shared/sound';

export function readDeluxeSoundEnabled(): boolean {
  return readGameSoundEnabled();
}

export function saveDeluxeSoundEnabled(enabled: boolean): void {
  saveGameSoundEnabled(enabled);
}

export type DeluxeSoundKind =
  'select' | 'play' | 'draw' | 'shuffle' | 'action' | 'wild' | 'penalty' | 'uno' | 'win' | 'lose';

let cachedNoiseBuffer: AudioBuffer | null = null;
let cachedNoiseCtx: AudioContext | null = null;

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (
    cachedNoiseBuffer &&
    cachedNoiseCtx === ctx &&
    cachedNoiseBuffer.sampleRate === ctx.sampleRate
  ) {
    return cachedNoiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.16);
  const buf = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  cachedNoiseBuffer = buf;
  cachedNoiseCtx = ctx;
  return buf;
}

/**
 * Процедурный звук карт для «УНО»:
 * фильтрованный шум имитирует мягкий шелест и шлепок карты по сукну, без скачивания mp3.
 */
export function playDeluxeSound(kind: DeluxeSoundKind, enabled: boolean): void {
  if (!enabled) return;
  const ctx = getSharedAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;

    const playNoise = (
      start: number,
      dur: number,
      filterFreq: number,
      filterQ: number,
      gainPeak: number,
      filterType: BiquadFilterType = 'bandpass',
    ) => {
      const src = ctx.createBufferSource();
      src.buffer = getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(filterFreq, start);
      filter.Q.setValueAtTime(filterQ, start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(start);
      src.stop(start + dur + 0.01);
    };

    const playTone = (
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

    if (kind === 'select') {
      playNoise(now, 0.035, 2200, 1.8, 0.045, 'highpass');
      playTone(540, 620, now, 0.04, 0.035, 'sine');
    } else if (kind === 'play') {
      // Crisp card snap onto felt + soft low thump
      playNoise(now, 0.075, 1650, 1.2, 0.14, 'bandpass');
      playTone(170, 95, now, 0.065, 0.11, 'sine');
    } else if (kind === 'draw') {
      // Soft paper slide out of deck
      playNoise(now, 0.11, 2400, 1.6, 0.09, 'bandpass');
      playTone(320, 260, now + 0.02, 0.07, 0.045, 'sine');
    } else if (kind === 'shuffle') {
      // Crisp 3-riffle card shuffle rustle
      playNoise(now, 0.055, 2500, 1.4, 0.085, 'bandpass');
      playNoise(now + 0.065, 0.055, 2900, 1.5, 0.095, 'bandpass');
      playNoise(now + 0.13, 0.07, 2200, 1.3, 0.09, 'bandpass');
    } else if (kind === 'action') {
      playNoise(now, 0.07, 1750, 1.1, 0.13, 'bandpass');
      playTone(460, 690, now + 0.01, 0.1, 0.085, 'triangle');
      playTone(690, 880, now + 0.08, 0.12, 0.08, 'triangle');
    } else if (kind === 'wild') {
      playNoise(now, 0.08, 1900, 1.0, 0.12, 'bandpass');
      playTone(523.25, 659.25, now, 0.12, 0.08, 'sine');
      playTone(659.25, 783.99, now + 0.06, 0.14, 0.08, 'triangle');
      playTone(783.99, 1046.5, now + 0.12, 0.18, 0.075, 'sine');
    } else if (kind === 'penalty') {
      // Punchy +2 / +4 impact
      playNoise(now, 0.1, 900, 0.9, 0.18, 'bandpass');
      playTone(210, 75, now, 0.16, 0.14, 'sawtooth');
      playTone(440, 310, now + 0.05, 0.15, 0.08, 'triangle');
    } else if (kind === 'uno') {
      playTone(659.25, 880, now, 0.11, 0.11, 'triangle');
      playTone(880, 1174.66, now + 0.09, 0.16, 0.12, 'triangle');
      playTone(1174.66, 1318.5, now + 0.18, 0.22, 0.1, 'sine');
    } else if (kind === 'win') {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((n, idx) => {
        playTone(n, n, now + idx * 0.085, idx === notes.length - 1 ? 0.35 : 0.14, 0.1, 'triangle');
      });
    } else {
      playTone(392, 329.63, now, 0.16, 0.09, 'sine');
      playTone(329.63, 246.94, now + 0.14, 0.26, 0.09, 'sine');
    }
  } catch {
    // ignore WebAudio errors (e.g. interrupted context on iOS)
  }
}
