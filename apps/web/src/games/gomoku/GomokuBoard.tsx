import type { GomokuBoardSize, GomokuCell, GomokuCoord, GomokuMatchDto } from '@budget/shared';
import { Palette, ZoomIn, ZoomOut } from 'lucide-react';
import type { GomokuBoardTheme, GomokuZoom } from './constants';
import { GOMOKU_THEMES } from './constants';

interface GomokuBoardProps {
  match: GomokuMatchDto;
  boardSize: GomokuBoardSize;
  boardTheme: GomokuBoardTheme;
  boardZoom: GomokuZoom;
  displayedBoard: GomokuCell[][];
  displayedLastMove: GomokuCoord | null;
  winningSet: ReadonlySet<string>;
  pendingCell: GomokuCoord | null;
  starCoords: readonly number[];
  replayActive: boolean;
  replayStep: number | null;
  isMovePending: boolean;
  onThemeChange: (theme: GomokuBoardTheme) => void;
  onToggleZoom: () => void;
  onCellClick: (x: number, y: number) => void;
}

export function GomokuBoard({
  match,
  boardSize,
  boardTheme,
  boardZoom,
  displayedBoard,
  displayedLastMove,
  winningSet,
  pendingCell,
  starCoords,
  replayActive,
  replayStep,
  isMovePending,
  onThemeChange,
  onToggleZoom,
  onCellClick,
}: GomokuBoardProps) {
  return (
    <>
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Тема доски"
          className="inline-flex items-center gap-1 rounded-xl border border-border bg-bg p-0.5"
        >
          <Palette className="ml-1.5 h-3 w-3 text-text-muted" aria-hidden="true" />
          {GOMOKU_THEMES.map((theme) => {
            const active = boardTheme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                aria-pressed={active}
                onClick={() => onThemeChange(theme.id)}
                className={`no-select rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                  active ? 'bg-accent text-accent-fg' : 'text-text-secondary hover:text-text'
                }`}
              >
                {theme.label}
              </button>
            );
          })}
        </div>

        {boardSize === 15 ? (
          <button
            type="button"
            onClick={onToggleZoom}
            aria-pressed={boardZoom === '1.5x'}
            aria-label={boardZoom === '1.5x' ? 'Уменьшить доску до 1×' : 'Увеличить доску до 1.5×'}
            className={`no-select inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-semibold tabular-nums transition-colors ${
              boardZoom === '1.5x'
                ? 'border-accent/50 bg-accent-soft text-accent'
                : 'border-border bg-bg text-text-secondary hover:text-text'
            }`}
          >
            {boardZoom === '1.5x' ? (
              <ZoomOut className="h-3.5 w-3.5" />
            ) : (
              <ZoomIn className="h-3.5 w-3.5" />
            )}
            <span>{boardZoom === '1.5x' ? '1.5×' : '1×'}</span>
          </button>
        ) : null}
      </div>

      <div
        className={`mx-auto w-full max-w-[480px] rounded-xl border ${
          boardTheme === 'wood'
            ? 'border-[#9c7236] bg-[#d9b070]'
            : boardTheme === 'amoled'
              ? 'border-zinc-800 bg-black'
              : 'border-border bg-bg'
        } ${
          boardSize === 15 && boardZoom === '1.5x'
            ? 'max-h-[70dvh] overflow-auto overscroll-contain scroll-smooth p-1 touch-pan-x touch-pan-y'
            : 'overflow-hidden p-1'
        }`}
      >
        <div
          className={`grid aspect-square gap-[1px] ${
            boardSize === 15 && boardZoom === '1.5x' ? 'w-[150%] max-w-none' : 'w-full'
          } ${
            boardTheme === 'wood'
              ? 'bg-[#a97d3e]'
              : boardTheme === 'amoled'
                ? 'bg-zinc-800'
                : 'bg-border/60'
          }`}
          style={{
            gridTemplateColumns: `repeat(${boardSize}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${boardSize}, minmax(0, 1fr))`,
          }}
        >
          {displayedBoard.map((row, y) =>
            row.map((cell, x) => {
              const isLast = displayedLastMove?.x === x && displayedLastMove?.y === y;
              const showWin = !replayActive || replayStep === match.moveHistory.length;
              const isWin = showWin && winningSet.has(`${x},${y}`);
              const isPending = pendingCell?.x === x && pendingCell?.y === y;
              const isStarPoint = starCoords.includes(x) && starCoords.includes(y);
              const cellMarkLabel =
                cell === 1
                  ? 'крестик X'
                  : cell === 2
                    ? 'нолик O'
                    : isPending
                      ? `предварительно поставлен ${match.mySymbol === 1 ? 'крестик X' : 'нолик O'}`
                      : 'пустая клетка';
              const cellStateSuffix = [
                isLast ? 'последний ход' : null,
                isWin ? 'выигрышная линия' : null,
              ]
                .filter((state): state is string => state !== null)
                .join(', ');
              const cellLabel = `Клетка ${x + 1}, ${y + 1}: ${cellMarkLabel}${cellStateSuffix ? `, ${cellStateSuffix}` : ''}`;

              const isZoomed = boardSize === 15 && boardZoom === '1.5x';
              const cellBg =
                boardTheme === 'wood'
                  ? isWin
                    ? 'bg-emerald-200 ring-2 ring-inset ring-emerald-700'
                    : isPending
                      ? 'bg-amber-200 ring-2 ring-inset ring-amber-800'
                      : isLast
                        ? 'bg-amber-100 ring-2 ring-inset ring-amber-700/80'
                        : 'bg-[#f0d19c] hover:bg-[#e8c383]'
                  : boardTheme === 'amoled'
                    ? isWin
                      ? 'bg-emerald-950 ring-2 ring-inset ring-emerald-400'
                      : isPending
                        ? 'bg-sky-950 ring-2 ring-inset ring-sky-400'
                        : isLast
                          ? 'bg-zinc-900 ring-2 ring-inset ring-amber-400/80'
                          : 'bg-black hover:bg-zinc-950'
                    : isWin
                      ? 'bg-income-soft text-income ring-2 ring-inset ring-income'
                      : isPending
                        ? 'bg-accent-soft ring-2 ring-inset ring-accent'
                        : isLast
                          ? 'bg-warning-soft ring-2 ring-inset ring-warning/70'
                          : 'bg-surface hover:bg-surface-subtle';

              const xTone = isWin
                ? boardTheme === 'amoled'
                  ? 'text-emerald-400'
                  : boardTheme === 'wood'
                    ? 'text-emerald-800'
                    : 'text-income'
                : boardTheme === 'amoled'
                  ? 'text-sky-400'
                  : boardTheme === 'wood'
                    ? 'text-zinc-900'
                    : 'text-accent';

              const oTone = isWin
                ? boardTheme === 'amoled'
                  ? 'text-emerald-400'
                  : boardTheme === 'wood'
                    ? 'text-emerald-800'
                    : 'text-income'
                : boardTheme === 'amoled'
                  ? 'text-rose-400'
                  : boardTheme === 'wood'
                    ? 'text-rose-700'
                    : 'text-expense';

              return (
                <button
                  key={`${x}-${y}`}
                  type="button"
                  disabled={!match.isMyTurn || cell !== 0 || isMovePending}
                  onClick={() => onCellClick(x, y)}
                  aria-label={cellLabel}
                  className={`no-select relative flex items-center justify-center font-extrabold leading-none transition-colors ${
                    boardSize === 11 || isZoomed ? 'text-sm sm:text-base' : 'text-[11px] sm:text-sm'
                  } ${cellBg}`}
                >
                  {cell === 0 && isStarPoint && !isPending ? (
                    <span
                      className={`h-1 w-1 rounded-full ${
                        boardTheme === 'wood'
                          ? 'bg-[#6e4e1f]/70'
                          : boardTheme === 'amoled'
                            ? 'bg-zinc-600'
                            : 'bg-text-muted/40'
                      }`}
                    />
                  ) : null}
                  {cell === 1 ? (
                    <span className={xTone}>X</span>
                  ) : cell === 2 ? (
                    <span className={oTone}>O</span>
                  ) : isPending ? (
                    <span className={`${match.mySymbol === 1 ? xTone : oTone} opacity-60`}>
                      {match.mySymbol === 1 ? 'X' : 'O'}
                    </span>
                  ) : null}
                </button>
              );
            }),
          )}
        </div>
      </div>
    </>
  );
}
