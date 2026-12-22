import { GAME_WAGER_MAX_LENGTH, GAME_WAGER_PRESETS } from '@budget/shared';
import { Gift } from 'lucide-react';
import { triggerHaptic } from '../../lib/haptics';

interface GameWagerPickerProps {
  value: string;
  onChange: (next: string) => void;
  label?: string;
}

/** Поле ввода и быстрые пресеты желания на кону (после победы конвертируется в купон). */
export function GameWagerPicker({
  value,
  onChange,
  label = 'Желание на кону (необязательно)',
}: GameWagerPickerProps) {
  return (
    <div className="space-y-2 rounded-xl border border-border bg-bg p-3">
      <div className="flex items-center gap-1.5 text-xs font-medium text-text-secondary">
        <Gift className="h-3.5 w-3.5 text-accent" />
        <span>{label}</span>
      </div>
      <input
        type="text"
        maxLength={GAME_WAGER_MAX_LENGTH}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Например, кофе в постель"
        className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-base text-text outline-none placeholder:text-text-muted focus:border-accent lg:text-sm"
      />
      <div className="flex flex-wrap gap-1.5">
        {GAME_WAGER_PRESETS.map((preset) => {
          const active = value.trim() === preset;
          return (
            <button
              key={preset}
              type="button"
              onClick={() => {
                triggerHaptic(6);
                onChange(active ? '' : preset);
              }}
              className={`no-select rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                active
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border bg-surface text-text-muted hover:text-text'
              }`}
            >
              {preset}
            </button>
          );
        })}
      </div>
    </div>
  );
}
