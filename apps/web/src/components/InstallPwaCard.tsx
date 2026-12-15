import { Download, Info, PlusSquare, Share, Smartphone } from 'lucide-react';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { triggerHaptic } from '../lib/haptics';

export function InstallPwaCard() {
  const { isStandalone, isIosSafari, canInstallAndroid, installing, promptInstall } =
    usePwaInstall();

  // Hide install instructions once running as installed standalone PWA
  if (isStandalone) {
    return null;
  }

  if (canInstallAndroid) {
    return (
      <section className="rounded-card border border-border bg-surface p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <Download className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-[15px] font-semibold text-text">Установить приложение</h3>
            <p className="mt-1 text-xs leading-relaxed text-text-secondary">
              Добавьте «Бюджет» на главный экран как отдельное приложение без панели браузера.
            </p>
            <button
              type="button"
              disabled={installing}
              onClick={() => {
                triggerHaptic(12);
                void promptInstall();
              }}
              className="no-select mt-3 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-accent-fg active:opacity-90 disabled:opacity-60"
            >
              <Download className="h-4 w-4" />
              {installing ? 'Установка...' : 'Установить приложение'}
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (isIosSafari) {
    return (
      <section className="rounded-card border border-border bg-surface p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <Smartphone className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-[15px] font-semibold text-text">Добавить на экран «Домой»</h3>
            <p className="mt-1 text-xs leading-relaxed text-text-secondary">
              Чтобы приложение работало на весь экран без панели Safari:
            </p>
            <ol className="mt-2.5 space-y-2 text-xs text-text">
              <li className="flex items-center gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-[11px] font-semibold text-text-secondary">
                  1
                </span>
                <span className="inline-flex flex-wrap items-center gap-1">
                  Нажмите кнопку <Share className="inline h-3.5 w-3.5 text-accent" />
                  <strong>«Поделиться»</strong> внизу Safari.
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-[11px] font-semibold text-text-secondary">
                  2
                </span>
                <span className="inline-flex flex-wrap items-center gap-1">
                  Выберите <PlusSquare className="inline h-3.5 w-3.5 text-accent" />
                  <strong>«На экран „Домой“»</strong> и нажмите «Добавить».
                </span>
              </li>
            </ol>
            <div className="mt-3 flex items-start gap-2 rounded-xl bg-surface-subtle p-2.5 text-[12px] leading-snug text-text-secondary">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <span>
                Важно: iOS хранит сессии Safari и установленного приложения раздельно. После
                добавления иконки выполните вход внутри открытого с экрана «Домой» приложения.
              </span>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-card border border-border bg-surface p-4">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-text-secondary">
          <Smartphone className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold text-text">Установка как приложение (PWA)</h3>
          <p className="mt-1 text-xs leading-relaxed text-text-secondary">
            На Android (Chrome / Samsung Internet) откройте меню браузера и выберите «Установить
            приложение» или «Добавить на гл. экран». На iPhone откройте сайт в Safari и выберите
            «Поделиться → На экран „Домой“» (вход нужно выполнить внутри установленного приложения).
          </p>
        </div>
      </div>
    </section>
  );
}
