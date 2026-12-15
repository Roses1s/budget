import {
  ArrowLeftRight,
  Gamepad2,
  LayoutGrid,
  MoreHorizontal,
  PieChart,
  Plus,
  WifiOff,
} from 'lucide-react';
import { type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useHealthQuery } from '../hooks/useHealth';
import { triggerHaptic } from '../lib/haptics';

interface MobileShellProps {
  children: ReactNode;
  onQuickAdd: () => void;
}

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Обзор',
  '/transactions': 'Операции',
  '/accounts': 'Счета',
  '/categories': 'Категории',
  '/budget': 'Бюджет',
  '/goals': 'Цели',
  '/analytics': 'Аналитика',
  '/games': 'Игры',
  '/games/battleship': 'Морской бой',
  '/more': 'Ещё',
};

const LEFT_NAV = [
  { to: '/', label: 'Обзор', icon: LayoutGrid, end: true },
  { to: '/transactions', label: 'Операции', icon: ArrowLeftRight, end: false },
];

const RIGHT_NAV = [
  { to: '/budget', label: 'Бюджет', icon: PieChart, end: false },
  { to: '/games', label: 'Игры', icon: Gamepad2, end: false },
  { to: '/more', label: 'Ещё', icon: MoreHorizontal, end: false },
];

export function MobileShell({ children, onQuickAdd }: MobileShellProps) {
  const { pathname } = useLocation();
  const title = ROUTE_TITLES[pathname] ?? 'Бюджет';
  const health = useHealthQuery();

  return (
    <div className="flex h-[100dvh] w-full flex-col bg-bg text-text">
      {/* Compact top header */}
      <header className="safe-pt safe-px shrink-0 border-b border-border bg-surface">
        <div className="flex h-12 items-center justify-between px-4">
          <h1 className="truncate text-[17px] font-semibold tracking-tight text-text">{title}</h1>
          {health.isError ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-expense-soft px-2.5 py-1 text-[11px] font-medium text-expense">
              <WifiOff className="h-3.5 w-3.5" />
              Нет связи
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-text-muted"
              title="Статус API"
            >
              <span
                className={`h-2 w-2 rounded-full ${health.isSuccess ? 'bg-income' : 'bg-warning'}`}
              />
              {health.isSuccess ? 'Онлайн' : 'Подключение'}
            </span>
          )}
        </div>
      </header>

      {/* Scrollable page content */}
      <main className="scroll-pane safe-px flex-1">
        <div className="mx-auto max-w-lg px-3.5 py-4 pb-6">{children}</div>
      </main>

      {/* Bottom navigation bar with centered prominent '+' button */}
      <nav
        aria-label="Основная навигация"
        className="safe-pb safe-px shrink-0 border-t border-border bg-surface"
      >
        <div className="grid h-[60px] grid-cols-6 items-center px-1">
          {LEFT_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => triggerHaptic(8)}
                className={({ isActive }) =>
                  `no-select flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 text-[10px] font-medium leading-none active:bg-surface-subtle ${
                    isActive ? 'text-accent' : 'text-text-muted'
                  }`
                }
              >
                <Icon className="h-5 w-5 shrink-0" strokeWidth={1.9} />
                <span className="max-w-full truncate">{item.label}</span>
              </NavLink>
            );
          })}

          {/* Prominent '+' quick-add button */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              aria-label="Добавить операцию"
              onClick={() => {
                triggerHaptic(12);
                onQuickAdd();
              }}
              className="no-select flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-accent-fg shadow-sm transition-transform active:scale-95"
            >
              <Plus className="h-6 w-6" strokeWidth={2.3} />
            </button>
          </div>

          {RIGHT_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => triggerHaptic(8)}
                className={({ isActive }) =>
                  `no-select flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 text-[10px] font-medium leading-none active:bg-surface-subtle ${
                    isActive ? 'text-accent' : 'text-text-muted'
                  }`
                }
              >
                <Icon className="h-5 w-5 shrink-0" strokeWidth={1.9} />
                <span className="max-w-full truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
