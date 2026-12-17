import { type TransactionType } from '@budget/shared';
import { ArrowLeftRight, Heart, LayoutGrid, MoreHorizontal, PieChart, WifiOff } from 'lucide-react';
import { type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { QuickAddFab } from '../components/QuickAddFab';
import { useMeQuery } from '../hooks/useAuth';
import { useHealthQuery } from '../hooks/useHealth';
import { triggerHaptic } from '../lib/haptics';
import { useRealtimeStore } from '../store/realtime';

interface MobileShellProps {
  children: ReactNode;
  onQuickAdd: (type?: TransactionType) => void;
  togetherBadgeCount?: number;
}

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Обзор',
  '/transactions': 'Операции',
  '/accounts': 'Счета',
  '/categories': 'Категории',
  '/budget': 'Бюджет',
  '/goals': 'Цели',
  '/analytics': 'Аналитика',
  '/together': 'Мы вдвоём',
  '/games': 'Игры',
  '/games/battleship': 'Морской бой',
  '/games/uno-deluxe': 'УНО',
  '/games/gomoku': '5 в ряд',
  '/games/quiz': 'Викторина',
  '/faq': 'FAQ',
  '/more': 'Ещё',
  '/more/profile': 'Профиль и безопасность',
};

const NAV_ITEMS = [
  { to: '/', label: 'Обзор', icon: LayoutGrid, end: true },
  { to: '/transactions', label: 'Операции', icon: ArrowLeftRight, end: false },
  { to: '/budget', label: 'Бюджет', icon: PieChart, end: false },
  { to: '/together', label: 'Вдвоём', icon: Heart, end: false },
  { to: '/more', label: 'Ещё', icon: MoreHorizontal, end: false },
];

export function MobileShell({ children, onQuickAdd, togetherBadgeCount = 0 }: MobileShellProps) {
  const { pathname } = useLocation();
  const title = ROUTE_TITLES[pathname] ?? 'Бюджет';
  const health = useHealthQuery();
  const { data: me } = useMeQuery();
  const partnerOnline = useRealtimeStore((s) => s.partnerOnline);
  const partnerName = me?.partner?.name ?? 'Партнёр';
  const isGamesRoute = pathname === '/games' || pathname.startsWith('/games/');
  const isTogetherRoute = pathname === '/together' || pathname.startsWith('/together/');
  const hideFab = isGamesRoute || isTogetherRoute;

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
          ) : health.isSuccess && partnerOnline ? (
            <span
              className="inline-flex items-center gap-1.5 rounded-full bg-income-soft px-2.5 py-1 text-[11px] font-medium text-income"
              title="Партнёр сейчас в приложении"
            >
              <span className="h-2 w-2 rounded-full bg-income" />
              <span className="max-w-[120px] truncate">{partnerName} в сети</span>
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

      {/* Scrollable page content (extra bottom clearance for floating '+' FAB) */}
      <main className="scroll-pane safe-px flex-1">
        <div className={`mx-auto max-w-lg px-3.5 py-4 ${hideFab ? 'pb-6' : 'pb-24'}`}>
          {children}
        </div>
      </main>

      {/* Floating '+' speed-dial button (hidden on Together & mini-games routes) */}
      <QuickAddFab onSelect={(type) => onQuickAdd(type)} hidden={hideFab} />

      {/* Bottom navigation bar (5 evenly spaced tabs) */}
      <nav
        aria-label="Основная навигация"
        className="safe-pb safe-px relative z-20 shrink-0 border-t border-border bg-surface"
      >
        <div className="grid h-[60px] grid-cols-5 items-center px-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => triggerHaptic(8)}
                className={({ isActive }) => {
                  const active = isActive || (item.to === '/together' && isGamesRoute);
                  return `no-select flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-medium leading-none active:bg-surface-subtle ${
                    active ? 'text-accent' : 'text-text-muted'
                  }`;
                }}
              >
                <span className="relative flex items-center justify-center">
                  <Icon className="h-5 w-5 shrink-0" strokeWidth={1.9} />
                  {item.to === '/together' && togetherBadgeCount > 0 ? (
                    <span
                      aria-label={`Новых уведомлений в разделе «Вдвоём»: ${togetherBadgeCount}`}
                      className="absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-expense px-1 text-[10px] font-semibold leading-none text-white tabular-nums"
                    >
                      {togetherBadgeCount > 9 ? '9+' : togetherBadgeCount}
                    </span>
                  ) : null}
                </span>
                <span className="max-w-full truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
