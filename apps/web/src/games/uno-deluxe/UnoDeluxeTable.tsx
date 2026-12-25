import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { ApiError } from '../../lib/api';
import { UnoDeluxeEffectsCanvas } from './UnoDeluxeEffectsCanvas';
import { UnoDeluxeFlightLayer } from './UnoDeluxeFlightLayer';
import { UnoCenterZone } from './UnoCenterZone';
import { UnoOpponentZone } from './UnoOpponentZone';
import { UnoPlayerHandZone } from './UnoPlayerHandZone';
import { UnoTableHeader } from './UnoTableHeader';
import { UnoTableModals } from './UnoTableModals';
import type { UnoDeluxeGameController } from './useUnoDeluxeGameController';
import { useUnoDeluxeTableViewModel } from './useUnoDeluxeTableViewModel';
import { AURA_COLORS } from './utils';
import { DELUXE_COLORS } from './UnoDeluxeCard';

export function UnoDeluxeTable({ controller }: { controller: UnoDeluxeGameController }) {
  const view = useUnoDeluxeTableViewModel(controller);
  const {
    matchId,
    tableRootRef,
    isShaking,
    fxRef,
    flights,
    handleFlightComplete,
    actionCallout,
    matchQuery,
    closeMatch,
    match,
  } = controller;
  const {
    theme,
    displayedActiveColor,
    activePalette,
    isPlayerTurn,
    displayedTopCard,
    handleTableSurfaceClick,
  } = view;

  if (!matchId) return null;
  return (
    <div
      ref={tableRootRef}
      role="dialog"
      aria-modal="true"
      aria-label="Стол партии УНО"
      tabIndex={-1}
      onClick={handleTableSurfaceClick}
      className={`fixed inset-0 z-40 flex h-[100dvh] w-full flex-col overflow-hidden text-white select-none ${
        isShaking ? 'animate-uno-table-shake' : ''
      }`}
      key={`table-root-${matchId}`}
      style={theme.bgStyle}
    >
      {/* 4 pre-rendered ambient color aura layers cross-faded purely on GPU opacity */}
      {AURA_COLORS.map((col) => (
        <div
          key={col}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-700 ease-out"
          style={{
            background: `radial-gradient(circle 290px at 50% 47%, ${DELUXE_COLORS[col].glow} 0%, transparent 72%)`,
            opacity: displayedActiveColor === col ? theme.ringOpacity + 0.38 : 0,
          }}
        />
      ))}
      {/* Subtle vignette around table edges */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          boxShadow: isPlayerTurn
            ? `inset 0 -36px 65px -24px ${activePalette.glow}, inset 0 0 90px rgba(0,0,0,0.45)`
            : 'inset 0 0 95px rgba(0,0,0,0.52)',
        }}
      />

      {/* Canvas 2D effects overlay */}
      <UnoDeluxeEffectsCanvas ref={fxRef} />

      {/* Real viewport FLIP flying cards layer (combos, swipes, draws, bot throws) */}
      <UnoDeluxeFlightLayer flights={flights} onComplete={handleFlightComplete} />

      {/* Cinematic non-blocking special action callout */}
      {actionCallout ? (
        <div
          key={actionCallout.key}
          aria-hidden="true"
          className="animate-uno-callout pointer-events-none fixed left-1/2 top-[43%] z-[47]"
        >
          <span
            className="inline-block rounded-full border-2 border-white/85 px-5 py-1.5 text-lg font-black uppercase tracking-wider text-white shadow-[0_12px_32px_rgba(0,0,0,0.6)]"
            style={{
              background:
                actionCallout.tone === 'amber'
                  ? 'linear-gradient(135deg, #f59e0b 0%, #dc2626 100%)'
                  : `linear-gradient(135deg, ${DELUXE_COLORS[actionCallout.tone].top} 0%, ${DELUXE_COLORS[actionCallout.tone].bottom} 100%)`,
            }}
          >
            {actionCallout.label}
          </span>
        </div>
      ) : null}

      <UnoTableHeader controller={controller} view={view} />

      {/* Loading or missing state */}
      {matchQuery.isError ? (
        (() => {
          const isMissing =
            matchQuery.error instanceof ApiError &&
            (matchQuery.error.status === 404 || matchQuery.error.status === 403);
          const errorMessage = isMissing
            ? 'Возможно, она была завершена или удалена. Вернитесь в лобби УНО.'
            : matchQuery.error instanceof Error && matchQuery.error.message
              ? matchQuery.error.message
              : 'Проверьте соединение и попробуйте снова.';
          return (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
              <AlertTriangle className="h-8 w-8 text-amber-300" />
              <div className="space-y-1">
                <div className="text-sm font-semibold text-white">
                  {isMissing ? 'Партия не найдена' : 'Не удалось загрузить партию'}
                </div>
                <p className="text-xs text-white/70">{errorMessage}</p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {!isMissing ? (
                  <button
                    type="button"
                    disabled={matchQuery.isFetching}
                    onClick={() => void matchQuery.refetch()}
                    className="no-select inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-zinc-900 hover:bg-white/90 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${matchQuery.isFetching ? 'animate-spin' : ''}`}
                    />
                    <span>Повторить</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={closeMatch}
                  className="no-select rounded-xl bg-white/15 px-4 py-2 text-xs font-semibold text-white ring-1 ring-white/25 hover:bg-white/25"
                >
                  Вернуться в лобби
                </button>
              </div>
            </div>
          );
        })()
      ) : matchQuery.isLoading || !match || !displayedTopCard ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3">
          <Loader2 className="h-7 w-7 animate-spin text-white/80" />
          <span className="text-xs text-white/75">Раскладываем колоду...</span>
        </div>
      ) : (
        <div className="relative z-10 flex min-h-0 flex-1 flex-col justify-between px-3 pb-2">
          <UnoOpponentZone controller={controller} view={view} />

          <UnoCenterZone controller={controller} view={view} />

          <UnoPlayerHandZone controller={controller} view={view} />
        </div>
      )}

      <UnoTableModals controller={controller} />
    </div>
  );
}
