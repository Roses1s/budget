import {
  getSharedAudioContext,
  playTone,
  readGameSoundEnabled,
  saveGameSoundEnabled,
} from '../shared/sound';

export function readSoundEnabled(): boolean {
  return readGameSoundEnabled();
}

export function saveSoundEnabled(enabled: boolean): void {
  saveGameSoundEnabled(enabled);
}

function tone(
  ctx: AudioContext,
  freq: number,
  endFreq: number,
  duration: number,
  type: OscillatorType,
  gainPeak: number,
  startOffset = 0,
): void {
  playTone(ctx, {
    freq,
    endFreq,
    duration,
    type,
    gainPeak,
    startOffset,
    attackSec: 0.015,
    attackRamp: 'linear',
  });
}

export function playBattleshipSound(
  kind: 'miss' | 'hit' | 'sunk' | 'win' | 'lose',
  enabled: boolean,
): void {
  if (!enabled) return;
  const ctx = getSharedAudioContext();
  if (!ctx) return;

  try {
    if (kind === 'miss') {
      // Soft water drop
      tone(ctx, 320, 170, 0.11, 'sine', 0.07);
    } else if (kind === 'hit') {
      // Crisp impact
      tone(ctx, 210, 85, 0.14, 'triangle', 0.12);
      tone(ctx, 540, 380, 0.09, 'sine', 0.06, 0.02);
    } else if (kind === 'sunk') {
      // Heavy double hit + confirmation chime
      tone(ctx, 180, 65, 0.22, 'sawtooth', 0.08);
      tone(ctx, 440, 587, 0.14, 'triangle', 0.08, 0.08);
    } else if (kind === 'win') {
      // Uplifting triad
      tone(ctx, 523.25, 523.25, 0.14, 'triangle', 0.08, 0);
      tone(ctx, 659.25, 659.25, 0.14, 'triangle', 0.08, 0.11);
      tone(ctx, 783.99, 783.99, 0.26, 'triangle', 0.09, 0.22);
    } else if (kind === 'lose') {
      // Calm descending pair
      tone(ctx, 349.23, 311.13, 0.18, 'sine', 0.07, 0);
      tone(ctx, 293.66, 220, 0.28, 'sine', 0.07, 0.16);
    }
  } catch {
    // Ignore WebAudio playback errors on locked devices
  }
}
