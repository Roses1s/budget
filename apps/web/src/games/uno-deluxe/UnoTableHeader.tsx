import {
  AlertTriangle,
  ArrowLeft,
  HelpCircle,
  History,
  Maximize2,
  MessageCircle,
  Minimize2,
  MoreVertical,
  Palette,
  Send,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { GAME_REACTION_MAX_LENGTH, UNO_QUICK_PHRASES } from '@budget/shared';
import { triggerHaptic } from '../../lib/haptics';
import { UnoDeluxeHistoryPopover } from './UnoDeluxeHistoryPopover';
import type { UnoDeluxeGameController } from './useUnoDeluxeGameController';
import type { UnoDeluxeTableViewModel } from './useUnoDeluxeTableViewModel';

export function UnoTableHeader({
  controller,
  view,
}: {
  controller: UnoDeluxeGameController;
  view: UnoDeluxeTableViewModel;
}) {
  const {
    match,
    closeMatch,
    cycleTheme,
    toggleSound,
    soundEnabled,
    canBrowserFullscreen,
    toggleFullscreen,
    isFullscreen,
    setShowPhrases,
    setShowHistory,
    setShowMenu,
    showMenu,
    toggleBotSpeed,
    botSpeed,
    setShowRules,
    menuDismiss,
    showPhrases,
    handleSendPhrase,
    setCustomPhrase,
    reactionMut,
    customPhrase,
    showHistory,
    closeHistory,
    setSurrenderConfirmOpen,
    surrenderMut,
    setShowSummary,
  } = controller;
  const { theme, botBusy } = view;

  return (
    <>
      {/* TOP HUD BAR (safe-area aware) */}
      <header className="safe-pt safe-px uno-deluxe-compact-header relative z-20 flex shrink-0 items-center justify-between gap-2 pb-1.5 [--safe-pt-extra:0.5rem] [--safe-px-extra:0.75rem]">
        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            closeMatch();
          }}
          aria-label="Выйти в лобби"
          className={`no-select inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold text-white/95 backdrop-blur-md transition-colors hover:bg-white/15 active:scale-95 ${theme.hudBg}`}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Лобби</span>
        </button>

        <div className="flex min-w-0 items-center gap-1.5">
          {match ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                setShowMenu(false);
                setShowPhrases(false);
                setShowHistory((v) => !v);
              }}
              aria-expanded={showHistory}
              aria-label="История последних ходов"
              className={`no-select inline-flex max-w-full items-center gap-1.5 truncate rounded-full border px-2.5 py-1 text-[11px] font-semibold text-white/95 backdrop-blur-md transition-colors hover:bg-white/15 active:scale-95 ${
                showHistory ? 'border-white/35 bg-white/20' : theme.hudBg
              }`}
            >
              <History className="h-3 w-3 shrink-0 opacity-80" />
              <span className="truncate">
                Ход {match.moveCount} · {match.rules === 'stack' ? 'Цепочка' : 'Классика'}
              </span>
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={cycleTheme}
            aria-label={`Сменить стол (${theme.label})`}
            title={`Тема стола: ${theme.label}`}
            className={`no-select flex h-9 w-9 items-center justify-center rounded-full border text-white/90 backdrop-blur-md transition-colors hover:bg-white/15 active:scale-95 ${theme.hudBg}`}
          >
            <Palette className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={toggleSound}
            aria-label={soundEnabled ? 'Выключить звук' : 'Включить звук'}
            className={`no-select flex h-9 w-9 items-center justify-center rounded-full border text-white/90 backdrop-blur-md transition-colors hover:bg-white/15 active:scale-95 ${theme.hudBg}`}
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4 opacity-60" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              setShowMenu(false);
              setShowHistory(false);
              setShowPhrases((v) => !v);
            }}
            aria-expanded={showPhrases}
            aria-label="Быстрые фразы"
            className={`no-select flex h-9 w-9 items-center justify-center rounded-full border text-white/90 backdrop-blur-md transition-colors hover:bg-white/15 active:scale-95 ${
              showPhrases ? 'bg-white/25' : theme.hudBg
            }`}
          >
            <MessageCircle className="h-4 w-4" />
          </button>

          {canBrowserFullscreen ? (
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Выйти из полного экрана' : 'На весь экран'}
              className={`no-select hidden h-9 w-9 items-center justify-center rounded-full border text-white/90 backdrop-blur-md transition-colors hover:bg-white/15 active:scale-95 sm:flex ${theme.hudBg}`}
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          ) : null}

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                setShowPhrases(false);
                setShowHistory(false);
                setShowMenu((v) => !v);
              }}
              aria-expanded={showMenu}
              aria-haspopup="menu"
              aria-label="Меню партии"
              className={`no-select flex h-9 w-9 items-center justify-center rounded-full border text-white/90 backdrop-blur-md transition-colors hover:bg-white/15 active:scale-95 ${theme.hudBg}`}
            >
              <MoreVertical className="h-4 w-4" />
            </button>

            {showMenu ? (
              <div
                data-uno-popover="menu"
                className="animate-fade-in absolute right-0 top-11 z-40 w-48 rounded-2xl border border-white/15 bg-zinc-950/95 p-1.5 text-xs shadow-2xl backdrop-blur-xl"
              >
                {match && match.mode !== 'pvp' ? (
                  <button
                    type="button"
                    onClick={toggleBotSpeed}
                    className="no-select flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-white/90 hover:bg-white/10"
                  >
                    <span className="flex items-center gap-2">
                      <Zap className="h-3.5 w-3.5" />
                      <span>Скорость бота</span>
                    </span>
                    <span className="rounded-md bg-white/15 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                      {botSpeed}×
                    </span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => menuDismiss.dismiss(() => setShowRules(true))}
                  className="no-select flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-white/90 hover:bg-white/10"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  <span>Правила игры</span>
                </button>
                {match && match.status === 'finished' && !botBusy ? (
                  <button
                    type="button"
                    onClick={() => menuDismiss.dismiss(() => setShowSummary(true))}
                    className="no-select flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-white/90 hover:bg-white/10"
                  >
                    <Trophy className="h-3.5 w-3.5" />
                    <span>Итоги партии</span>
                  </button>
                ) : null}
                {match && match.status === 'playing' ? (
                  <button
                    type="button"
                    onClick={() => menuDismiss.dismiss(() => setSurrenderConfirmOpen(true))}
                    disabled={surrenderMut.isPending}
                    className="no-select flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-red-400 hover:bg-red-500/15"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>
                      {match.moveCount === 0 && !match.drawnCardId ? 'Отменить партию' : 'Сдаться'}
                    </span>
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {/* Quick phrases popover */}
      {showPhrases ? (
        <div
          data-uno-popover="phrases"
          className="animate-fade-in absolute left-1/2 top-[calc(env(safe-area-inset-top,0px)+3.5rem)] z-30 w-[calc(100%-24px)] max-w-md -translate-x-1/2 px-1"
        >
          <div className="space-y-2 rounded-2xl border border-white/15 bg-zinc-950/90 p-2.5 shadow-2xl backdrop-blur-xl">
            <div className="flex flex-wrap justify-center gap-1.5">
              {UNO_QUICK_PHRASES.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  onClick={() => void handleSendPhrase(phrase)}
                  className="no-select rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/20 active:scale-95"
                >
                  {phrase}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendPhrase(customPhrase);
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={customPhrase}
                onChange={(e) => setCustomPhrase(e.target.value)}
                maxLength={GAME_REACTION_MAX_LENGTH}
                disabled={reactionMut.isPending}
                placeholder="Своя фраза…"
                aria-label="Своя короткая фраза"
                className="h-9 min-w-0 flex-1 rounded-xl border border-white/15 bg-white/10 px-3 text-base text-white placeholder:text-white/50 focus:border-amber-300/70 focus:outline-none disabled:opacity-50 lg:text-xs"
              />
              <button
                type="submit"
                disabled={reactionMut.isPending || customPhrase.trim().length === 0}
                aria-label="Отправить фразу"
                className="no-select inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-zinc-950 transition-opacity hover:opacity-95 active:scale-95 disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      ) : null}

      {/* Recent move history popover */}
      {showHistory && match ? (
        <UnoDeluxeHistoryPopover events={match.recentEvents} onClose={closeHistory} />
      ) : null}
    </>
  );
}
