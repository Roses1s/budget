import { type GameReactionDto } from '@budget/shared';
import { MessageSquare } from 'lucide-react';
import { triggerHaptic } from '../../lib/haptics';

interface GameReactionBarProps {
  phrases: readonly string[];
  lastReaction: GameReactionDto | null;
  pending?: boolean;
  onSend: (text: string) => void;
}

/** Панель быстрых текстовых реакций и показа последней фразы партнёра в PvP-партиях. */
export function GameReactionBar({
  phrases,
  lastReaction,
  pending = false,
  onSend,
}: GameReactionBarProps) {
  return (
    <div className="space-y-2">
      {lastReaction ? (
        <div
          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
            lastReaction.by === 'opponent'
              ? 'border-accent/40 bg-accent-soft/60 text-text'
              : 'border-border bg-bg text-text-secondary'
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5 shrink-0 text-accent" />
          <span className="min-w-0 truncate">
            <strong className="font-semibold text-text">
              {lastReaction.by === 'me' ? 'Вы' : lastReaction.senderName}:
            </strong>{' '}
            «{lastReaction.text}»
          </span>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-1.5">
        {phrases.map((phrase) => (
          <button
            key={phrase}
            type="button"
            disabled={pending}
            onClick={() => {
              triggerHaptic(6);
              onSend(phrase);
            }}
            className="no-select rounded-full border border-border bg-bg px-2.5 py-1 text-[11px] font-medium text-text-secondary transition-colors hover:border-accent hover:text-text active:scale-95 disabled:opacity-50"
          >
            {phrase}
          </button>
        ))}
      </div>
    </div>
  );
}
