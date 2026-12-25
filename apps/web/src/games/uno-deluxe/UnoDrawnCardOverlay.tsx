import { Check, Flame, Send } from 'lucide-react';
import { triggerHaptic } from '../../lib/haptics';
import { UnoDeluxeCard } from './UnoDeluxeCard';
import { playDeluxeSound } from './sound';
import type { UnoDeluxeGameController } from './useUnoDeluxeGameController';
import type { UnoDeluxeTableViewModel } from './useUnoDeluxeTableViewModel';

export function UnoDrawnCardOverlay({
  controller,
  view,
}: {
  controller: UnoDeluxeGameController;
  view: UnoDeluxeTableViewModel;
}) {
  const {
    drawnOverlayReady,
    handlePass,
    triggerPlaySelection,
    preArmedUno,
    setPreArmedUno,
    soundEnabled,
  } = controller;
  const { drawnCardObj, isPlayerTurn, canPreArmUno, busy } = view;

  return (
    <>
      {/* 3D Drawn Card Decision Overlay (synced after card back reaches player) */}
      {drawnCardObj && isPlayerTurn && drawnOverlayReady ? (
        <div className="animate-fade-in absolute inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2.5 rounded-3xl border border-white/20 bg-zinc-950/88 p-3.5 shadow-2xl backdrop-blur-xl">
          <div className="text-xs font-semibold text-amber-200">Вытянутая карта подходит!</div>
          <div className="animate-uno-flip-reveal">
            <UnoDeluxeCard card={drawnCardObj} size="md" selected />
          </div>
          {canPreArmUno ? (
            <button
              type="button"
              aria-pressed={preArmedUno}
              onClick={() => {
                triggerHaptic(14);
                playDeluxeSound('select', soundEnabled);
                setPreArmedUno((v) => !v);
              }}
              className={`no-select inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-extrabold uppercase tracking-wide text-white ring-2 transition-all active:scale-95 ${
                preArmedUno
                  ? 'bg-gradient-to-r from-emerald-500 to-amber-500 ring-white'
                  : 'bg-gradient-to-r from-amber-500 to-orange-600 ring-amber-200'
              }`}
            >
              {preArmedUno ? (
                <>
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                  <span>УНО! заряжено</span>
                </>
              ) : (
                <>
                  <Flame className="h-3.5 w-3.5" />
                  <span>Сказать «УНО!»</span>
                </>
              )}
            </button>
          ) : null}
          <div className="flex w-full max-w-xs gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => triggerPlaySelection([drawnCardObj.id])}
              className="no-select flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 text-xs font-bold text-white shadow-lg active:scale-95 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Сыграть сейчас</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePass()}
              className="no-select flex h-10 flex-1 items-center justify-center rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-semibold text-white/90 active:scale-95 disabled:opacity-50"
            >
              Оставить
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
