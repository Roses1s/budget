import { GOMOKU_BOARD_SIZES, type GomokuBoardSize, type GomokuDifficulty } from '@budget/shared';
import { Bot, Gift, Users } from 'lucide-react';
import { GameWagerPicker } from '../shared/GameWagerPicker';
import { GOMOKU_DIFFICULTY_LABELS } from './constants';

interface GomokuLobbyControlsProps {
  boardSize: GomokuBoardSize;
  botDifficulty: GomokuDifficulty;
  wagerOpen: boolean;
  wagerInput: string;
  isCreating: boolean;
  onBoardSizeChange: (size: GomokuBoardSize) => void;
  onBotDifficultyChange: (difficulty: GomokuDifficulty) => void;
  onCreatePvp: () => void;
  onCreateBot: () => void;
  onToggleWager: () => void;
  onWagerChange: (value: string) => void;
}

export function GomokuLobbyControls({
  boardSize,
  botDifficulty,
  wagerOpen,
  wagerInput,
  isCreating,
  onBoardSizeChange,
  onBotDifficultyChange,
  onCreatePvp,
  onCreateBot,
  onToggleWager,
  onWagerChange,
}: GomokuLobbyControlsProps) {
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Новая партия">
          <button
            type="button"
            disabled={isCreating}
            onClick={onCreatePvp}
            className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-fg hover:opacity-95 disabled:opacity-50"
          >
            <Users className="h-4 w-4" />
            <span>{wagerInput.trim() ? 'Вдвоём на желание' : 'Друг с другом'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleWager}
            aria-pressed={wagerOpen || Boolean(wagerInput.trim())}
            className={`no-select inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
              wagerOpen || wagerInput.trim()
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface text-text-secondary hover:text-text'
            }`}
          >
            <Gift className="h-3.5 w-3.5" />
            <span>На желание</span>
          </button>

          <button
            type="button"
            disabled={isCreating}
            onClick={onCreateBot}
            className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 text-xs font-medium text-text hover:bg-surface-subtle disabled:opacity-50"
          >
            <Bot className="h-4 w-4 text-accent" />
            <span>Против бота</span>
          </button>
        </div>

        <fieldset className="min-w-0 rounded-xl border border-border bg-surface px-2.5 pb-2 pt-0.5">
          <legend className="px-1 text-[10px] font-semibold uppercase tracking-wide text-text-muted">
            Размер поля
          </legend>
          <div className="inline-flex rounded-lg border border-border bg-bg p-0.5" role="group">
            {GOMOKU_BOARD_SIZES.map((size) => (
              <button
                key={size}
                type="button"
                aria-pressed={boardSize === size}
                onClick={() => onBoardSizeChange(size)}
                className={`no-select rounded-md px-2.5 py-1.5 text-[11px] font-medium tabular-nums transition-colors ${
                  boardSize === size
                    ? 'bg-accent-soft text-accent'
                    : 'text-text-muted hover:text-text'
                }`}
              >
                {size}×{size}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="min-w-0 rounded-xl border border-accent/40 bg-accent-soft/40 px-2.5 pb-2 pt-0.5">
          <legend className="px-1 text-[10px] font-semibold uppercase tracking-wide text-accent">
            Сложность бота
          </legend>
          <div
            className="inline-flex rounded-lg border border-accent/30 bg-surface p-0.5"
            role="group"
          >
            {(Object.keys(GOMOKU_DIFFICULTY_LABELS) as GomokuDifficulty[]).map((difficulty) => (
              <button
                key={difficulty}
                type="button"
                aria-pressed={botDifficulty === difficulty}
                onClick={() => onBotDifficultyChange(difficulty)}
                className={`no-select rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                  botDifficulty === difficulty
                    ? 'bg-accent text-accent-fg'
                    : 'text-text-muted hover:text-text'
                }`}
              >
                {GOMOKU_DIFFICULTY_LABELS[difficulty]}
              </button>
            ))}
          </div>
        </fieldset>
      </div>

      {wagerOpen ? <GameWagerPicker value={wagerInput} onChange={onWagerChange} /> : null}
    </div>
  );
}
