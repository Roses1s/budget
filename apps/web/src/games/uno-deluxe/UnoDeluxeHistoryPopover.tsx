import type { UnoEventEntry } from '@budget/shared';
import { History, X } from 'lucide-react';
import { DELUXE_COLORS } from './UnoDeluxeCard';
import { formatEventClock } from './utils';

interface UnoDeluxeHistoryPopoverProps {
  events: readonly UnoEventEntry[];
  opponentName: string;
  onClose: () => void;
}

export function UnoDeluxeHistoryPopover({
  events,
  opponentName,
  onClose,
}: UnoDeluxeHistoryPopoverProps) {
  return (
    <div
      data-uno-popover="history"
      className="animate-fade-in relative z-30 mx-auto w-[calc(100%-24px)] max-w-md px-1"
    >
      <div className="rounded-2xl border border-white/15 bg-zinc-950/92 p-3 shadow-2xl backdrop-blur-xl">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white/95">
            <History className="h-3.5 w-3.5 text-amber-300" />
            <span>Последние ходы</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть историю"
            className="no-select flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        {events.length === 0 ? (
          <div className="py-2 text-center text-[11px] text-white/60">
            Ходов пока нет — партия только началась
          </div>
        ) : (
          <ul className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5 text-[11px]">
            {[...events].reverse().map((ev, idx) => {
              const dotColor =
                ev.chosenColor && ev.chosenColor in DELUXE_COLORS
                  ? DELUXE_COLORS[ev.chosenColor].top
                  : ev.card && ev.card.color !== 'wild'
                    ? DELUXE_COLORS[ev.card.color].top
                    : ev.type === 'catch' || ev.type === 'penalty'
                      ? '#ef4444'
                      : ev.type === 'uno'
                        ? '#f59e0b'
                        : '#a1a1aa';
              return (
                <li
                  key={`${ev.at}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-xl bg-white/6 px-2.5 py-1.5"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: dotColor }}
                    />
                    <span
                      className={`shrink-0 font-semibold ${
                        ev.by === 'me' ? 'text-emerald-300' : 'text-amber-200'
                      }`}
                    >
                      {ev.by === 'me' ? 'Вы' : opponentName}:
                    </span>
                    <span className="truncate text-white/90">{ev.text}</span>
                  </div>
                  <span className="shrink-0 tabular-nums text-[10px] text-white/45">
                    {formatEventClock(ev.at)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
