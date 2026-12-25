import { UNO_COLOR_LABELS, formatUnoCardLabel } from '@budget/shared';
import { ArrowUpDown, Play, RefreshCw, Trophy } from 'lucide-react';
import { DELUXE_COLORS, UnoDeluxeCard } from './UnoDeluxeCard';
import type { UnoDeluxeGameController } from './useUnoDeluxeGameController';
import type { UnoDeluxeTableViewModel } from './useUnoDeluxeTableViewModel';

export function UnoPlayerHandZone({
  controller,
  view,
}: {
  controller: UnoDeluxeGameController;
  view: UnoDeluxeTableViewModel;
}) {
  const {
    match,
    visibleBubble,
    handleToggleSortMode,
    sortMode,
    optimisticFlight,
    setShowSummary,
    rematchMut,
    handleRematch,
    closeMatch,
    handScrollHints,
    handScrollRef,
    syncHandScrollHints,
    comboCompatibleIds,
    displayedHand,
    cardButtonRefs,
    handleCardTap,
    handleCardPointerDown,
    handleCardPointerMove,
    handleCardPointerEnd,
    cardDragLayerRefs,
    cardInnerRefs,
    recentDrawnHandCardId,
    draggingCardId,
    isDealing,
    selectedCardIds,
    preArmedUno,
    triggerPlaySelection,
  } = controller;
  const {
    theme,
    isLargeHand,
    showComboBar,
    comboTargetColor,
    selectedCards,
    firstSelectedCard,
    comboRemainingIds,
    canCycleComboColor,
    handleCycleComboColor,
    handleSelectAllCombo,
    totalComboCount,
    myName,
    displayedPendingDraw,
    isMatchPoint,
    isPlayerTurn,
    canPreArmUno,
    playableSet,
    drawnCardObj,
    botBusy,
    busy,
  } = view;
  if (!match) return null;

  return (
    <>
      {/* =============== BOTTOM ZONE: PLAYER CONTROLS + ADAPTIVE CARD FAN =============== */}
      <div className="safe-pb relative z-20 shrink-0 [--safe-pb-extra:0.5rem]">
        {/* My speech bubble */}
        {visibleBubble && visibleBubble.by === 'me' ? (
          <div
            key={visibleBubble.key}
            className="animate-uno-bubble-pop pointer-events-none absolute -top-9 left-1/2 z-30 -translate-x-1/2 rounded-2xl border border-white/25 bg-white px-3.5 py-1 text-xs font-semibold text-zinc-900 shadow-xl"
          >
            {visibleBubble.text}
          </div>
        ) : null}

        {/* Compact combo helper bar (separate row so toolbar stays uncrowded on 360px) */}
        {showComboBar ? (
          <div
            data-uno-popover
            className="animate-fade-in mx-1 mb-1.5 flex min-w-0 items-center justify-between gap-2 rounded-2xl border border-amber-300/35 bg-amber-400/15 px-3 py-1 text-[11px] font-semibold text-amber-100 shadow-sm backdrop-blur-md"
          >
            <div className="flex min-w-0 items-center gap-1.5">
              {selectedCards.length > 1 && comboTargetColor ? (
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/50"
                  style={{ backgroundColor: DELUXE_COLORS[comboTargetColor].top }}
                />
              ) : null}
              <span className="truncate">
                {selectedCards.length > 1
                  ? comboTargetColor
                    ? `Комбо (${selectedCards.length}) · цвет: ${UNO_COLOR_LABELS[comboTargetColor]}`
                    : `Комбо (${selectedCards.length})`
                  : `Есть ещё ${comboRemainingIds.length} «${firstSelectedCard?.value ?? ''}» для комбо`}
              </span>
            </div>
            {canCycleComboColor || comboRemainingIds.length > 0 ? (
              <div className="flex shrink-0 items-center gap-1.5">
                {canCycleComboColor ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleCycleComboColor}
                    aria-label="Сменить итоговый цвет комбо"
                    className="no-select inline-flex shrink-0 items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-50 ring-1 ring-amber-200/35 transition-colors hover:bg-white/25 active:scale-95 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>{comboRemainingIds.length > 0 ? 'Цвет' : 'Сменить цвет'}</span>
                  </button>
                ) : null}
                {comboRemainingIds.length > 0 ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSelectAllCombo}
                    className="no-select shrink-0 rounded-full bg-amber-300 px-2.5 py-0.5 text-[11px] font-extrabold text-zinc-950 shadow-sm active:scale-95 disabled:opacity-50"
                  >
                    + Все ({totalComboCount})
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Compact player toolbar: sort toggle + combo play button */}
        <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggleSortMode}
              className={`no-select inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold text-white/90 backdrop-blur-md active:scale-95 ${theme.hudBg}`}
            >
              <ArrowUpDown className="h-3 w-3" />
              <span>{sortMode === 'color' ? 'По цвету' : 'По цифрам'}</span>
            </button>
            <span className="text-[11px] font-semibold text-white/75 tabular-nums">
              {myName}: {displayedHand.length}
            </span>
            {match.myUnoDeclared && !optimisticFlight ? (
              <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-black uppercase text-white shadow-[0_0_12px_rgba(245,158,11,0.75)]">
                UNO!
              </span>
            ) : isMatchPoint && match.canDeclareUno && !botBusy ? (
              <span className="animate-pulse rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-black uppercase text-white">
                1 карта!
              </span>
            ) : null}
          </div>

          {selectedCardIds.length > 0 && isPlayerTurn && !drawnCardObj ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => triggerPlaySelection(selectedCardIds)}
              className="no-select inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-extrabold text-zinc-900 shadow-lg active:scale-95 disabled:opacity-50"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>
                {selectedCardIds.length > 1
                  ? `Кинуть комбо (${selectedCardIds.length})`
                  : 'Положить'}
              </span>
              {selectedCardIds.length > 1 && comboTargetColor ? (
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/20"
                  style={{ backgroundColor: DELUXE_COLORS[comboTargetColor].top }}
                />
              ) : null}
            </button>
          ) : match.status === 'finished' && !botBusy ? (
            <button
              type="button"
              onClick={() => setShowSummary(true)}
              className="no-select inline-flex h-8 items-center gap-1.5 rounded-full bg-amber-400 px-3.5 text-xs font-extrabold text-zinc-950 shadow-lg active:scale-95"
            >
              <Trophy className="h-3.5 w-3.5" />
              <span>Итоги / Реванш</span>
            </button>
          ) : match.status === 'abandoned' ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={rematchMut.isPending}
                onClick={() => void handleRematch()}
                className="no-select inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-xs font-bold text-zinc-900 shadow-lg active:scale-95 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${rematchMut.isPending ? 'animate-spin' : ''}`} />
                <span>
                  {rematchMut.isPending
                    ? 'Создаём...'
                    : match.rematchMatchId
                      ? 'К реваншу'
                      : 'Реванш'}
                </span>
              </button>
              <button
                type="button"
                onClick={closeMatch}
                className="no-select inline-flex h-8 items-center rounded-full bg-white/15 px-3 text-xs font-semibold text-white ring-1 ring-white/20 hover:bg-white/25"
              >
                В лобби
              </button>
            </div>
          ) : isPlayerTurn ? (
            <span className="text-[10px] font-medium text-white/75">
              {canPreArmUno
                ? preArmedUno
                  ? 'УНО! заряжено — кидайте карту'
                  : 'Останется 1 карта — нажмите «УНО!»'
                : 'Свайп вверх или 2 тапа'}
            </span>
          ) : null}
        </div>

        {/* Adaptive Player Hand Fan with smart edge scroll hints */}
        <div className="relative">
          {isLargeHand && handScrollHints.left ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 z-30 w-7 bg-gradient-to-r from-black/45 to-transparent"
            />
          ) : null}
          {isLargeHand && handScrollHints.right ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 z-30 w-7 bg-gradient-to-l from-black/45 to-transparent"
            />
          ) : null}
          <div
            ref={handScrollRef}
            onScroll={syncHandScrollHints}
            data-large-hand={isLargeHand}
            className={`uno-deluxe-compact-hand flex items-end ${
              isLargeHand
                ? 'overflow-x-auto px-4 pt-[44px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
                : 'justify-center overflow-visible px-1 pt-7'
            } pb-1`}
          >
            <div className="flex items-end">
              {displayedHand.map((card, idx) => {
                const selIdx = selectedCardIds.indexOf(card.id);
                const isSelected = selIdx !== -1;
                const isPlayable = isPlayerTurn
                  ? match.drawnCardId
                    ? card.id === match.drawnCardId
                    : playableSet.has(card.id)
                  : false;
                const isComboBonus = comboCompatibleIds.has(card.id);
                const isDimmed = isPlayerTurn && !isPlayable && !isSelected && !isComboBonus;
                const isFreshlyDrawn = recentDrawnHandCardId === card.id;

                const total = displayedHand.length;
                const mid = (total - 1) / 2;
                const offset = idx - mid;

                // Gentle fan curve when <= 8 cards; readable subtle tilt when 9+ cards
                const angle = isLargeHand ? Math.max(-6, Math.min(6, offset * 0.9)) : offset * 4.2;
                const archY = isLargeHand ? 0 : Math.abs(offset) * Math.abs(offset) * 1.4;
                const liftY = isSelected
                  ? -26
                  : isPlayerTurn && (isPlayable || isComboBonus)
                    ? -6
                    : 4;
                const overlapMargin =
                  idx === 0 ? 0 : total <= 4 ? -8 : total <= 6 ? -18 : total <= 8 ? -28 : -24;

                return (
                  <button
                    key={card.id}
                    ref={(node) => {
                      if (node) cardButtonRefs.current.set(card.id, node);
                      else cardButtonRefs.current.delete(card.id);
                    }}
                    type="button"
                    onClick={() => handleCardTap(card)}
                    onPointerDown={(e) => handleCardPointerDown(card, e)}
                    onPointerMove={(e) => handleCardPointerMove(card, e)}
                    onPointerUp={handleCardPointerEnd}
                    onPointerCancel={(e) => handleCardPointerEnd(e, false)}
                    aria-label={formatUnoCardLabel(card)}
                    aria-pressed={isSelected}
                    className="no-select relative shrink-0 touch-pan-x transition-[transform,margin,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    style={{
                      marginLeft: overlapMargin,
                      zIndex: draggingCardId === card.id ? 70 : isSelected ? 40 + selIdx : idx + 1,
                      transform: `translate3d(0, ${archY + liftY}px, 0) rotate(${isSelected ? 0 : angle}deg) scale(${isSelected ? 1.08 : 1})`,
                    }}
                  >
                    <div
                      ref={(node) => {
                        if (node) cardDragLayerRefs.current.set(card.id, node);
                        else cardDragLayerRefs.current.delete(card.id);
                      }}
                      className={`uno-deluxe-drag-layer ${draggingCardId === card.id ? 'is-dragging' : ''}`}
                    >
                      <div
                        ref={(node) => {
                          if (node) cardInnerRefs.current.set(card.id, node);
                          else cardInnerRefs.current.delete(card.id);
                        }}
                        className={
                          isFreshlyDrawn
                            ? 'animate-uno-card-enter'
                            : isDealing
                              ? 'animate-uno-deal-card'
                              : undefined
                        }
                        style={isDealing ? { animationDelay: `${idx * 36}ms` } : undefined}
                      >
                        <UnoDeluxeCard
                          card={card}
                          size="md"
                          selected={isSelected}
                          playable={isPlayable}
                          highlightGold={
                            isComboBonus ||
                            (displayedPendingDraw > 0 && isPlayable) ||
                            isFreshlyDrawn ||
                            isMatchPoint
                          }
                          dimmed={isDimmed}
                          comboIndex={selectedCardIds.length > 1 && isSelected ? selIdx + 1 : null}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
