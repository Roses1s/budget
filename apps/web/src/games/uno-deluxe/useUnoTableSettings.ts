import { useEffect, useRef, useState } from 'react';
import { readGameSoundEnabled, saveGameSoundEnabled } from '../shared/sound';
import { triggerHaptic } from '../../lib/haptics';
import { playDeluxeSound } from './sound';
import {
  readBotSpeed,
  readHandSortMode,
  readTableTheme,
  saveBotSpeed,
  saveTableTheme,
  TABLE_THEMES,
  THEME_ORDER,
  type BotSpeed,
  type HandSortMode,
  type TableTheme,
} from './utils';

export function useUnoTableSettings({
  setTableNotice,
}: {
  setTableNotice: (text: string) => void;
}) {
  const [tableTheme, setTableTheme] = useState<TableTheme>(() => readTableTheme());
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readGameSoundEnabled());
  const [sortMode, setSortMode] = useState<HandSortMode>(() => readHandSortMode());
  const [botSpeed, setBotSpeed] = useState<BotSpeed>(() => readBotSpeed());
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const botSpeedRef = useRef(botSpeed);

  useEffect(() => {
    botSpeedRef.current = botSpeed;
  }, [botSpeed]);

  const cycleTheme = () => {
    triggerHaptic(8);
    const idx = THEME_ORDER.indexOf(tableTheme);
    const next = THEME_ORDER[(idx + 1) % THEME_ORDER.length]!;
    setTableTheme(next);
    saveTableTheme(next);
    setTableNotice(`Тема стола: ${TABLE_THEMES[next].label}`);
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    saveGameSoundEnabled(next);
    triggerHaptic(6);
    if (next) playDeluxeSound('select', true);
  };

  const toggleBotSpeed = () => {
    const next: BotSpeed = botSpeed === 1 ? 2 : 1;
    setBotSpeed(next);
    saveBotSpeed(next);
    setTableNotice(next === 2 ? 'Скорость бота: 2× (быстро)' : 'Скорость бота: 1× (обычная)');
    playDeluxeSound('select', soundEnabled);
    triggerHaptic(8);
  };

  return {
    tableTheme,
    setTableTheme,
    soundEnabled,
    setSoundEnabled,
    sortMode,
    setSortMode,
    botSpeed,
    setBotSpeed,
    soundEnabledRef,
    botSpeedRef,
    cycleTheme,
    toggleSound,
    toggleBotSpeed,
  };
}
