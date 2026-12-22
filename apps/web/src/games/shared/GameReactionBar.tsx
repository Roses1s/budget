import { GAME_REACTION_MAX_LENGTH, type GameReactionDto } from '@budget/shared';
import { MessageSquare, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { triggerHaptic } from '../../lib/haptics';

interface GameReactionBarProps {
  phrases: readonly string[];
  lastReaction: GameReactionDto | null;
  pending?: boolean;
  onSend: (text: string) => void | Promise<unknown>;
}

/** Панель быстрых текстовых реакций, своей короткой фразы (до 80 символов) и показа последней фразы партнёра в PvP-партиях. */
export function GameReactionBar({
  phrases,
  lastReaction,
  pending = false,
  onSend,
}: GameReactionBarProps) {
  const [customText, setCustomText] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = customText.trim();
    if (!trimmed || pending) return;
    triggerHaptic(6);
    try {
      await onSend(trimmed);
      setCustomText('');
    } catch {
      // Keep customText intact when send fails; caller displays the error message
    }
  };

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
          <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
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

      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <input
          type="text"
          value={customText}
          onChange={(e) => setCustomText(e.target.value)}
          maxLength={GAME_REACTION_MAX_LENGTH}
          disabled={pending}
          placeholder="Своя фраза…"
          aria-label="Своя короткая фраза"
          className="h-9 min-w-0 flex-1 rounded-xl border border-border bg-bg px-3 text-base text-text placeholder:text-text-muted focus:border-accent focus:outline-none disabled:opacity-50 lg:text-xs"
        />
        <button
          type="submit"
          disabled={pending || customText.trim().length === 0}
          aria-label="Отправить фразу"
          className="no-select inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-fg transition-opacity hover:opacity-95 active:scale-95 disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
