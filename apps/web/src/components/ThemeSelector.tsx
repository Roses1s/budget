import { type ThemePreference } from '@budget/shared';
import { Contrast, Monitor, Moon, Sun } from 'lucide-react';
import { useUpdateProfileMutation } from '../hooks/useAuth';
import { triggerHaptic } from '../lib/haptics';
import { usePreferencesStore } from '../store/preferences';

const OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  hint: string;
  icon: typeof Sun;
}> = [
  { value: 'system', label: 'Как в системе', hint: 'Автоматически', icon: Monitor },
  { value: 'light', label: 'Светлая', hint: 'Спокойный белый', icon: Sun },
  { value: 'dark', label: 'Тёмная', hint: 'Сине-графитовая', icon: Moon },
  { value: 'amoled', label: 'AMOLED', hint: 'Чистый чёрный', icon: Contrast },
];

export function ThemeSelector() {
  const theme = usePreferencesStore((s) => s.theme);
  const setTheme = usePreferencesStore((s) => s.setTheme);
  const updateProfile = useUpdateProfileMutation();

  return (
    <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Тема оформления">
      {OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const active = theme === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => {
              triggerHaptic(10);
              setTheme(opt.value);
              updateProfile.mutate({ theme: opt.value });
            }}
            className={`no-select flex min-h-[60px] flex-col items-start justify-center rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
              active
                ? 'border-accent bg-accent-soft text-text'
                : 'border-border bg-surface text-text active:bg-surface-subtle'
            }`}
          >
            <div className="flex items-center gap-2">
              <Icon className={`h-4 w-4 ${active ? 'text-accent' : 'text-text-secondary'}`} />
              <span className="text-sm font-medium">{opt.label}</span>
            </div>
            <span className="mt-0.5 text-xs text-text-muted">{opt.hint}</span>
          </button>
        );
      })}
    </div>
  );
}
