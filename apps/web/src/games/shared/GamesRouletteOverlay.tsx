import { GAME_SHORT_TITLES, GAME_WAGER_PRESETS, type GameSlug } from '@budget/shared';
import { ArrowRight, Check, Copy, Dices, Gift } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AdaptiveOverlay } from '../../components/AdaptiveOverlay';
import { triggerHaptic } from '../../lib/haptics';
import { dismissTopHistoryOverlay } from '../../lib/historyOverlayStack';
import { GAME_MODULES, getGameModule } from '../registry';

interface GamesRouletteOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

function pickRandom<T>(items: readonly T[], exclude?: T | null): T {
  const pool =
    exclude !== undefined && exclude !== null && items.length > 1
      ? items.filter((item) => item !== exclude)
      : items;
  return pool[Math.floor(Math.random() * pool.length)]!;
}

export function GamesRouletteOverlay({ open, onOpenChange }: GamesRouletteOverlayProps) {
  const navigate = useNavigate();
  const [includeWager, setIncludeWager] = useState(true);
  const [isSpinning, setIsSpinning] = useState(false);
  const [candidateId, setCandidateId] = useState<GameSlug | null>(null);
  const [pickedId, setPickedId] = useState<GameSlug | null>(null);
  const [pickedWager, setPickedWager] = useState<string | null>(null);
  const [copiedWager, setCopiedWager] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTimers = () => {
    for (const t of timersRef.current) clearTimeout(t);
    timersRef.current = [];
  };

  useEffect(() => {
    if (!open) {
      clearTimers();
      setIsSpinning(false);
      setCopiedWager(false);
    }
    return clearTimers;
  }, [open]);

  const handleSpin = () => {
    if (isSpinning) return;
    triggerHaptic(12);
    clearTimers();
    setCopiedWager(false);
    setCopyError(false);

    const winner = pickRandom(GAME_MODULES, pickedId ? getGameModule(pickedId) : null);
    const wager = includeWager ? pickRandom(GAME_WAGER_PRESETS, pickedWager) : null;

    if (prefersReducedMotion()) {
      setCandidateId(null);
      setPickedId(winner.id);
      setPickedWager(wager);
      return;
    }

    setIsSpinning(true);
    setPickedId(null);
    setPickedWager(null);

    const steps = 8;
    for (let i = 0; i < steps; i++) {
      const t = setTimeout(() => {
        const preview = GAME_MODULES[Math.floor(Math.random() * GAME_MODULES.length)]!;
        setCandidateId(preview.id);
      }, i * 75);
      timersRef.current.push(t);
    }

    const done = setTimeout(
      () => {
        setIsSpinning(false);
        setCandidateId(null);
        setPickedId(winner.id);
        setPickedWager(wager);
        triggerHaptic(16);
      },
      steps * 75 + 40,
    );
    timersRef.current.push(done);
  };

  const handleCopyWager = async () => {
    if (!pickedWager) return;
    setCopyError(false);
    try {
      await navigator.clipboard.writeText(pickedWager);
      setCopiedWager(true);
      triggerHaptic(8);
      const t = setTimeout(() => setCopiedWager(false), 1800);
      timersRef.current.push(t);
    } catch {
      setCopyError(true);
      triggerHaptic(20);
      const t = setTimeout(() => setCopyError(false), 3000);
      timersRef.current.push(t);
    }
  };

  const shownId = isSpinning ? candidateId : pickedId;
  const shownGame = shownId ? getGameModule(shownId) : undefined;
  const ShownIcon = shownGame?.icon ?? Dices;

  return (
    <AdaptiveOverlay
      open={open}
      onOpenChange={onOpenChange}
      title="Во что сыграем?"
      description="Случайный выбор игры из каталога"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            aria-pressed={includeWager}
            onClick={() => {
              triggerHaptic(6);
              setIncludeWager((v) => !v);
            }}
            className={`no-select inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
              includeWager
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-bg text-text-secondary'
            }`}
          >
            <Gift className="h-3.5 w-3.5" />
            <span>+ случайное желание</span>
          </button>

          <button
            type="button"
            disabled={isSpinning}
            onClick={handleSpin}
            className="no-select inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-fg active:scale-95 disabled:opacity-70"
          >
            <Dices className={`h-4 w-4 ${isSpinning ? 'animate-spin' : ''}`} />
            <span>{isSpinning ? 'Крутим…' : pickedId ? 'Ещё раз' : 'Крутить'}</span>
          </button>
        </div>

        {shownGame ? (
          <div
            className={`rounded-2xl border p-4 transition-colors ${
              isSpinning ? 'border-border bg-surface-subtle/60' : 'border-accent bg-accent-soft/50'
            }`}
          >
            <div className="text-[11px] font-semibold uppercase tracking-wide text-accent">
              {isSpinning ? 'Выбираем…' : 'Выбор рулетки'}
            </div>
            <div className="mt-2.5 flex items-center gap-3">
              <span
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white"
                style={{ backgroundColor: shownGame.accentColor }}
              >
                <ShownIcon className="h-6 w-6" />
              </span>
              <div className="min-w-0">
                <div className="text-base font-semibold text-text">{shownGame.title}</div>
                <p className="mt-0.5 text-xs text-text-secondary">{shownGame.subtitle}</p>
              </div>
            </div>

            {!isSpinning && pickedWager ? (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-accent/25 bg-surface px-3 py-2">
                <div className="flex min-w-0 items-center gap-1.5 text-xs text-text">
                  <Gift className="h-3.5 w-3.5 shrink-0 text-accent" />
                  <span className="truncate font-medium">На кону: {pickedWager}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyWager()}
                  aria-label="Скопировать желание"
                  className="no-select inline-flex shrink-0 items-center gap-1 rounded-lg border border-border bg-bg px-2 py-1 text-[11px] font-medium text-text-secondary hover:text-text"
                >
                  {copiedWager ? (
                    <>
                      <Check className="h-3 w-3 text-income" />
                      <span>Скопировано</span>
                    </>
                  ) : copyError ? (
                    <span className="text-expense">Не удалось</span>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Копировать</span>
                    </>
                  )}
                </button>
              </div>
            ) : null}

            {!isSpinning ? (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  const wagerQuery = pickedWager ? `?wager=${encodeURIComponent(pickedWager)}` : '';
                  const target = `/games/${shownGame.id}${wagerQuery}`;
                  if (!dismissTopHistoryOverlay(() => navigate(target))) {
                    onOpenChange(false);
                    navigate(target);
                  }
                }}
                className="no-select mt-3.5 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-fg hover:opacity-95 active:scale-[0.99]"
              >
                <span>
                  Открыть «
                  {shownGame.id === 'quiz'
                    ? 'Викторину'
                    : (GAME_SHORT_TITLES[shownGame.id] ?? shownGame.title)}
                  »
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border p-6 text-center text-xs text-text-muted">
            Нажмите «Крутить» — рулетка выберет игру
            {includeWager ? ' и желание на кону' : ''}.
          </div>
        )}
      </div>
    </AdaptiveOverlay>
  );
}

export default GamesRouletteOverlay;
