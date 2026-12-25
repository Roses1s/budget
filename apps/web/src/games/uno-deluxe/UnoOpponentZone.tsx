import { Bot, Gift } from 'lucide-react';
import { UnoDeluxeCardBack } from './UnoDeluxeCard';
import type { UnoDeluxeGameController } from './useUnoDeluxeGameController';
import type { UnoDeluxeTableViewModel } from './useUnoDeluxeTableViewModel';
import { formatCardCount } from './utils';

export function UnoOpponentZone({
  controller,
  view,
}: {
  controller: UnoDeluxeGameController;
  view: UnoDeluxeTableViewModel;
}) {
  const { match, partnerOnline, partnerMatchKey, opponentFanRef, visibleBubble } = controller;
  const { isPlayerTurn, displayedOppCount, displayedOpponentUno, botBusy, oppVisualCount } = view;
  if (!match) return null;

  return (
    <>
      {/* =============== TOP ZONE: OPPONENT AVATAR + FAN OF CARD BACKS =============== */}
      <div className="relative flex shrink-0 flex-col items-center pt-0.5">
        <div className="flex items-center gap-2.5">
          <div
            className={`relative flex h-9 w-9 items-center justify-center rounded-full border-2 text-xs font-bold shadow-md transition-all ${
              !isPlayerTurn && match.status === 'playing'
                ? 'border-amber-300 bg-amber-500/25 shadow-[0_0_16px_rgba(251,191,36,0.55)]'
                : 'border-white/25 bg-black/35'
            }`}
          >
            {match.mode === 'pvp' ? (
              <span>{(match.opponentName[0] ?? 'П').toUpperCase()}</span>
            ) : (
              <Bot className="h-4 w-4" />
            )}
            {match.mode === 'pvp' && partnerOnline ? (
              <span
                className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-zinc-900 ${
                  partnerMatchKey === `uno-deluxe:${match.id}`
                    ? 'animate-pulse bg-amber-300'
                    : 'bg-emerald-400'
                }`}
                title={partnerMatchKey === `uno-deluxe:${match.id}` ? 'За этим столом' : 'В сети'}
              />
            ) : null}
          </div>

          <div className="flex flex-col">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-white drop-shadow">{match.opponentName}</span>
              <span className="rounded-full bg-black/45 px-2 py-0.5 text-[10px] font-bold tabular-nums text-white/90 ring-1 ring-white/15">
                {formatCardCount(displayedOppCount)}
              </span>
              {match.mode === 'pvp' &&
              partnerOnline &&
              partnerMatchKey === `uno-deluxe:${match.id}` ? (
                <span className="rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200 ring-1 ring-amber-300/35">
                  за столом
                </span>
              ) : null}
              {displayedOpponentUno ? (
                <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-black uppercase text-white shadow">
                  UNO!
                </span>
              ) : !botBusy && match.canCatchOpponentUno ? (
                <span className="animate-pulse rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-black uppercase text-white shadow">
                  Без УНО!
                </span>
              ) : null}
            </div>
            {match.wager ? (
              <span className="flex items-center gap-1 text-[10px] text-amber-200/90">
                <Gift className="h-3 w-3" />
                <span className="max-w-[200px] truncate">{match.wager}</span>
              </span>
            ) : null}
          </div>
        </div>

        {/* Opponent speech bubble */}
        {visibleBubble && visibleBubble.by === 'opponent' ? (
          <div
            key={visibleBubble.key}
            className="animate-uno-bubble-pop pointer-events-none absolute top-11 z-30 rounded-2xl border border-white/25 bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-900 shadow-xl"
          >
            {visibleBubble.text}
          </div>
        ) : null}

        {/* Opponent card backs arc fan */}
        <div
          ref={opponentFanRef}
          className="relative mt-1 flex h-[52px] items-start justify-center overflow-visible"
        >
          {Array.from({ length: oppVisualCount }).map((_, idx) => {
            const mid = (oppVisualCount - 1) / 2;
            const offset = idx - mid;
            const angle = offset * (oppVisualCount > 8 ? 3.8 : 5.2);
            const dropY = Math.abs(offset) * 1.6;
            return (
              <div
                key={idx}
                className="transition-[transform,margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  marginLeft: idx === 0 ? 0 : oppVisualCount > 8 ? -24 : -18,
                  transform: `translate3d(0, ${dropY}px, 0) rotate(${angle}deg)`,
                  zIndex: idx,
                }}
              >
                <UnoDeluxeCardBack size="xs" />
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
