import { UNO_COLOR_LABELS } from '@budget/shared';
import { Check, Flame, SkipForward } from 'lucide-react';
import { triggerHaptic } from '../../lib/haptics';
import { UnoDeluxeCard, UnoDeluxeCardBack } from './UnoDeluxeCard';
import { playDeluxeSound } from './sound';
import { UnoDrawnCardOverlay } from './UnoDrawnCardOverlay';
import type { UnoDeluxeGameController } from './useUnoDeluxeGameController';
import type { UnoDeluxeTableViewModel } from './useUnoDeluxeTableViewModel';
import { formatCardCount, PREV_CARD_TRANSFORMS } from './utils';

export function UnoCenterZone({
  controller,
  view,
}: {
  controller: UnoDeluxeGameController;
  view: UnoDeluxeTableViewModel;
}) {
  const {
    match,
    deckSlotRef,
    handleDraw,
    isDeckShuffling,
    discardSlotRef,
    fliedTopCardIdsRef,
    flyOrigin,
    unoMut,
    handleUnoAction,
    actionError,
    tableNotice,
    skipBotReplay,
    preArmedUno,
    setPreArmedUno,
    soundEnabled,
  } = controller;
  const {
    displayedTopCard,
    displayedActiveColor,
    displayedPendingDraw,
    displayedDeckCount,
    displayedPrevCards,
    activePalette,
    botBusy,
    busy,
    isPlayerTurn,
    drawnCardObj,
    canPreArmUno,
    orbitClockwise,
  } = view;
  if (!match || !displayedTopCard) return null;

  return (
    <>
      {/* =============== CENTER ZONE: ORBIT RING + DECK + 4-CARD DISCARD PILE =============== */}
      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center">
        {/* Rotating glowing turn-direction orbit ring */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        >
          <div
            className={`uno-deluxe-compact-orbit h-[238px] w-[238px] rounded-full transition-colors duration-500 sm:h-[268px] sm:w-[268px] ${
              orbitClockwise ? 'animate-uno-orbit-cw' : 'animate-uno-orbit-ccw'
            }`}
          >
            <svg viewBox="0 0 240 240" className="h-full w-full">
              <circle
                cx="120"
                cy="120"
                r="108"
                fill="none"
                stroke={activePalette.top}
                strokeOpacity="0.45"
                strokeWidth="2.5"
                strokeDasharray="18 14"
              />
              {/* Directional arrowheads on top and bottom of ring */}
              <polygon
                points={orbitClockwise ? '128,12 114,5 114,19' : '112,12 126,5 126,19'}
                fill={activePalette.top}
                fillOpacity="0.9"
              />
              <polygon
                points={orbitClockwise ? '112,228 126,221 126,235' : '128,228 114,221 114,235'}
                fill={activePalette.top}
                fillOpacity="0.9"
              />
            </svg>
          </div>
        </div>

        {/* Active color pill & turn badge above center cards */}
        <div className="relative z-10 mb-2 flex items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold text-white shadow-lg ring-1 ring-white/25 transition-colors duration-300"
            style={{ backgroundColor: activePalette.accent }}
          >
            <span className="h-2 w-2 rounded-full bg-white" />
            <span>{UNO_COLOR_LABELS[displayedActiveColor]}</span>
          </span>

          <span
            className={`rounded-full px-3 py-1 text-[11px] font-semibold backdrop-blur-md ring-1 ${
              match.status === 'finished' && !botBusy
                ? 'bg-amber-500/30 text-amber-100 ring-amber-300/40'
                : match.status === 'abandoned'
                  ? 'bg-white/15 text-white/80 ring-white/20'
                  : isPlayerTurn
                    ? 'bg-emerald-500/30 text-emerald-100 ring-emerald-300/45'
                    : 'bg-black/40 text-white/85 ring-white/15'
            }`}
          >
            {botBusy
              ? `${match.opponentName} ходит...`
              : match.status === 'finished'
                ? match.didIWin
                  ? 'Победа!'
                  : 'Партия завершена'
                : match.status === 'abandoned'
                  ? 'Партия отменена'
                  : isPlayerTurn
                    ? displayedPendingDraw > 0
                      ? `Штраф +${displayedPendingDraw}!`
                      : 'Ваш ход'
                    : `Ход: ${match.opponentName}`}
          </span>
        </div>

        {/* Physical 3D Deck + Living 4-card Discard Pile */}
        <div className="relative z-10 flex items-center justify-center gap-7 sm:gap-11">
          {/* Draw Deck */}
          {(() => {
            const deckCanDraw = isPlayerTurn && !busy && !match.drawnCardId;
            const deckMustDraw =
              deckCanDraw && (match.playableCardIds.length === 0 || displayedPendingDraw > 0);
            const isPenaltyPulse = deckMustDraw && displayedPendingDraw > 0;
            return (
              <div className="flex flex-col items-center gap-1.5">
                <div ref={deckSlotRef} className="relative">
                  {/* Concentric expanding ripple rings when player needs to draw */}
                  {deckMustDraw ? (
                    <>
                      <span
                        aria-hidden="true"
                        className={`animate-uno-deck-ripple pointer-events-none absolute -inset-1.5 rounded-[18px] border-2 ${
                          isPenaltyPulse
                            ? 'border-red-400/90 shadow-[0_0_24px_rgba(239,68,68,0.7)]'
                            : 'border-amber-300/90 shadow-[0_0_24px_rgba(251,191,36,0.7)]'
                        }`}
                      />
                      <span
                        aria-hidden="true"
                        className={`animate-uno-deck-ripple pointer-events-none absolute -inset-1.5 rounded-[18px] border-2 ${
                          isPenaltyPulse ? 'border-red-400/75' : 'border-amber-300/75'
                        }`}
                        style={{ animationDelay: '0.68s' }}
                      />
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute -inset-2.5 rounded-2xl blur-md ${
                          isPenaltyPulse ? 'bg-red-500/40' : 'bg-amber-400/35'
                        }`}
                      />
                    </>
                  ) : null}

                  <button
                    type="button"
                    disabled={!deckCanDraw}
                    onClick={() => void handleDraw()}
                    aria-label={
                      displayedPendingDraw > 0
                        ? `Взять штраф ${formatCardCount(displayedPendingDraw, 'acc')}`
                        : 'Взять карту из колоды'
                    }
                    className={`no-select group relative transition-transform duration-200 ease-out ${
                      isDeckShuffling
                        ? 'animate-uno-deck-shuffle'
                        : deckMustDraw
                          ? 'animate-uno-deck-pulse'
                          : ''
                    } ${
                      deckCanDraw
                        ? 'cursor-pointer hover:-translate-y-0.5 active:scale-95'
                        : 'cursor-default opacity-85'
                    }`}
                  >
                    {/* Physical deck thickness layers */}
                    {displayedDeckCount > 12 ? (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 translate-x-[6px] translate-y-[6px] rounded-[14px] border border-white/30 bg-zinc-950/90"
                      />
                    ) : null}
                    {displayedDeckCount > 3 ? (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 translate-x-[3px] translate-y-[3px] rounded-[14px] border border-white/45 bg-zinc-900"
                      />
                    ) : null}

                    <UnoDeluxeCardBack
                      size="lg"
                      countLabel={`${displayedDeckCount}`}
                      penaltyBadge={displayedPendingDraw > 0 ? `+${displayedPendingDraw}` : null}
                      highlight={deckMustDraw && !isPenaltyPulse}
                    />
                  </button>
                </div>

                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold transition-colors duration-300 ${
                    isPenaltyPulse
                      ? 'bg-red-500/90 text-white shadow-[0_0_12px_rgba(239,68,68,0.65)]'
                      : deckMustDraw
                        ? 'bg-amber-400 text-zinc-950 shadow-[0_0_12px_rgba(251,191,36,0.65)]'
                        : 'text-white/80 drop-shadow'
                  }`}
                >
                  {displayedPendingDraw > 0 && isPlayerTurn
                    ? `Забрать +${displayedPendingDraw}`
                    : deckMustDraw
                      ? 'Возьмите карту'
                      : 'Колода'}
                </span>
              </div>
            );
          })()}

          {/* Discard Pile (up to 4 previous cards fanned underneath + top card) */}
          <div className="flex flex-col items-center gap-1.5">
            <div ref={discardSlotRef} className="relative h-[132px] w-[90px]">
              {displayedPrevCards.slice(-4).map((prevCard, idx) => (
                <div
                  key={prevCard.id}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-80 transition-transform duration-300 ease-out"
                  style={{
                    transform: PREV_CARD_TRANSFORMS[idx % PREV_CARD_TRANSFORMS.length],
                  }}
                >
                  <UnoDeluxeCard card={prevCard} size="lg" />
                </div>
              ))}

              <div
                key={displayedTopCard.id}
                className={`relative z-10 ${
                  fliedTopCardIdsRef.current.has(displayedTopCard.id)
                    ? ''
                    : flyOrigin === 'player'
                      ? 'animate-uno-fly-player'
                      : 'animate-uno-fly-opponent'
                }`}
              >
                <UnoDeluxeCard
                  card={displayedTopCard}
                  size="lg"
                  activeWildColor={
                    displayedTopCard.color === 'wild' ? displayedActiveColor : undefined
                  }
                />
              </div>
            </div>
            <span className="text-[11px] font-semibold text-white/80 drop-shadow">Сброс</span>
          </div>
        </div>

        {/* Prominent center UNO action: catch opponent / emergency declare / pre-arm before 2nd-to-last card */}
        {!botBusy && match.canCatchOpponentUno ? (
          <button
            type="button"
            disabled={unoMut.isPending}
            onClick={() => void handleUnoAction('catch')}
            className="no-select uno-deluxe-compact-actions relative z-20 mt-2.5 inline-flex h-11 animate-bounce items-center gap-2 rounded-full bg-gradient-to-r from-red-600 via-rose-600 to-red-700 px-5 text-xs font-black uppercase tracking-wider text-white shadow-[0_0_28px_rgba(239,68,68,0.9)] ring-2 ring-white active:scale-95 disabled:opacity-50 sm:text-sm"
          >
            <Flame className="h-4 w-4" />
            <span>Поймать на «УНО!» (+2)</span>
          </button>
        ) : !botBusy && match.canDeclareUno ? (
          <button
            type="button"
            disabled={unoMut.isPending}
            onClick={() => void handleUnoAction('declare')}
            className="no-select uno-deluxe-compact-actions relative z-20 mt-2.5 inline-flex h-11 animate-pulse items-center gap-2 rounded-full bg-gradient-to-r from-amber-500 via-orange-500 to-red-600 px-6 text-sm font-black uppercase tracking-wider text-white shadow-[0_0_28px_rgba(249,115,22,0.85)] ring-2 ring-white active:scale-95 disabled:opacity-50"
          >
            <Flame className="h-4 w-4" />
            <span>Кричать «УНО!»</span>
          </button>
        ) : canPreArmUno && !drawnCardObj ? (
          <button
            type="button"
            aria-pressed={preArmedUno}
            onClick={() => {
              triggerHaptic(14);
              playDeluxeSound('select', soundEnabled);
              setPreArmedUno((v) => !v);
            }}
            className={`no-select uno-deluxe-compact-actions relative z-20 mt-2.5 inline-flex h-10 items-center gap-2 rounded-full px-5 text-xs font-extrabold uppercase tracking-wide text-white ring-2 transition-all active:scale-95 ${
              preArmedUno
                ? 'bg-gradient-to-r from-emerald-500 to-amber-500 shadow-[0_0_24px_rgba(16,185,129,0.75)] ring-white'
                : 'animate-pulse bg-gradient-to-r from-amber-500 via-orange-500 to-red-500 shadow-[0_0_22px_rgba(245,158,11,0.75)] ring-amber-200'
            }`}
          >
            {preArmedUno ? (
              <>
                <Check className="h-4 w-4 stroke-[3]" />
                <span>УНО! заряжено — ходите</span>
              </>
            ) : (
              <>
                <Flame className="h-4 w-4" />
                <span>Сказать «УНО!» перед ходом</span>
              </>
            )}
          </button>
        ) : null}

        {/* Dynamic status / hint pill */}
        {actionError || tableNotice || botBusy || (displayedPendingDraw > 0 && isPlayerTurn) ? (
          <div
            className={`animate-fade-in relative z-40 mt-2 flex w-fit max-w-[92%] flex-wrap items-center justify-center gap-2 whitespace-normal break-words rounded-2xl px-3.5 py-1.5 text-center text-[11px] font-semibold shadow-md backdrop-blur-md ${
              actionError
                ? 'bg-red-600/90 text-white'
                : displayedPendingDraw > 0 && isPlayerTurn && !tableNotice
                  ? 'bg-red-500/35 text-red-100 ring-1 ring-red-300/40'
                  : 'bg-black/45 text-white/95 ring-1 ring-white/15'
            }`}
          >
            <span role={actionError ? 'alert' : 'status'}>
              {actionError
                ? actionError
                : tableNotice
                  ? tableNotice
                  : botBusy
                    ? 'Бот делает ход…'
                    : match.playableCardIds.length > 0
                      ? match.pendingDrawType === 'wild4'
                        ? `Перебейте +4 или заберите ${formatCardCount(displayedPendingDraw, 'acc')}`
                        : `Перебейте +2 или +4, либо заберите ${formatCardCount(displayedPendingDraw, 'acc')}`
                      : `Нет защиты — нажмите на колоду, чтобы взять ${formatCardCount(displayedPendingDraw, 'acc')}`}
            </span>
            {botBusy ? (
              <button
                type="button"
                onClick={skipBotReplay}
                aria-label="Пропустить ход бота"
                className="no-select inline-flex shrink-0 items-center gap-1 rounded-full bg-white/15 px-2 py-1 text-[10px] font-bold text-white ring-1 ring-white/20 hover:bg-white/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <SkipForward className="h-3 w-3" />
                <span>Пропустить</span>
              </button>
            ) : null}
          </div>
        ) : null}

        <UnoDrawnCardOverlay controller={controller} view={view} />
      </div>
    </>
  );
}
