import { type ThemePreference } from '@budget/shared';
import {
  ArrowLeftRight,
  BarChart3,
  Contrast,
  Gamepad2,
  Heart,
  HelpCircle,
  LayoutGrid,
  Monitor,
  Moon,
  PieChart,
  Plus,
  Search,
  Settings,
  Sun,
  Tag,
  Target,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useMeQuery, useUpdateProfileMutation } from '../hooks/useAuth';
import { useHealthQuery } from '../hooks/useHealth';
import { usePreferencesStore } from '../store/preferences';
import { useRealtimeStore } from '../store/realtime';

interface DesktopShellProps {
  children: ReactNode;
  compact: boolean; // true for tablet (768–1023px), false for desktop (>=1024px)
  onQuickAdd: () => void;
  gamesBadgeCount?: number;
  togetherBadgeCount?: number;
}

const SIDEBAR_NAV = [
  { to: '/', label: 'Обзор', icon: LayoutGrid, end: true },
  { to: '/transactions', label: 'Операции', icon: ArrowLeftRight, end: false },
  { to: '/accounts', label: 'Счета', icon: Wallet, end: false },
  { to: '/categories', label: 'Категории', icon: Tag, end: false },
  { to: '/budget', label: 'Бюджет', icon: PieChart, end: false },
  { to: '/goals', label: 'Цели', icon: Target, end: false },
  { to: '/analytics', label: 'Аналитика', icon: BarChart3, end: false },
  { to: '/together', label: 'Вдвоём', icon: Heart, end: false },
  { to: '/games', label: 'Игры', icon: Gamepad2, end: false },
  { to: '/faq', label: 'FAQ', icon: HelpCircle, end: false },
  { to: '/more', label: 'Профиль', icon: Settings, end: false },
];

const THEME_CYCLE: ThemePreference[] = ['light', 'dark', 'amoled', 'system'];

const THEME_ICONS: Record<ThemePreference, typeof Sun> = {
  light: Sun,
  dark: Moon,
  amoled: Contrast,
  system: Monitor,
};

const THEME_LABELS: Record<ThemePreference, string> = {
  light: 'Светлая',
  dark: 'Тёмная',
  amoled: 'AMOLED',
  system: 'Система',
};

export function DesktopShell({
  children,
  compact,
  onQuickAdd,
  gamesBadgeCount = 0,
  togetherBadgeCount = 0,
}: DesktopShellProps) {
  const searchRef = useRef<HTMLInputElement>(null);
  const [searchParams] = useSearchParams();
  const [searchValue, setSearchValue] = useState(() => searchParams.get('q') ?? '');
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const health = useHealthQuery();
  const { data: me } = useMeQuery();
  const updateProfile = useUpdateProfileMutation();
  const theme = usePreferencesStore((s) => s.theme);
  const setTheme = usePreferencesStore((s) => s.setTheme);
  const realtimeStatus = useRealtimeStore((s) => s.status);
  const partnerOnline = useRealtimeStore((s) => s.partnerOnline);

  const ThemeIcon = THEME_ICONS[theme];

  // Keep header search box aligned with URL query on /transactions navigation / browser back / reset
  useEffect(() => {
    const next = pathname === '/transactions' ? (searchParams.get('q') ?? '') : '';
    setSearchValue((prev) => (prev === next ? prev : next));
  }, [pathname, searchParams]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      const isEditing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;

      if (event.key === 'Escape' && document.activeElement === searchRef.current) {
        searchRef.current?.blur();
        return;
      }

      if (isEditing || document.querySelector('[aria-modal="true"]')) return;
      // Do not hijack single-key shortcuts while browsing or playing inside /games
      if (pathname === '/games' || pathname.startsWith('/games/')) return;

      if (event.key === '/') {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.key === 'n' || event.key === 'N' || event.key === 'т' || event.key === 'Т') {
        event.preventDefault();
        onQuickAdd();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onQuickAdd, pathname]);

  const cycleTheme = () => {
    const idx = THEME_CYCLE.indexOf(theme);
    const next = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length] ?? 'system';
    setTheme(next);
    updateProfile.mutate({ theme: next });
  };

  const handleSearchChange = (value: string) => {
    setSearchValue(value);
    if (pathname === '/transactions') {
      const next = new URLSearchParams(searchParams);
      if (value.trim()) next.set('q', value);
      else next.delete('q');
      navigate(`/transactions${next.toString() ? `?${next.toString()}` : ''}`, { replace: true });
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchValue.trim();
    navigate(`/transactions${trimmed ? `?q=${encodeURIComponent(trimmed)}` : ''}`);
  };

  return (
    <div className="flex h-[100dvh] w-full bg-bg text-text">
      {/* Left Sidebar */}
      <aside
        className={`flex shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-150 ${
          compact ? 'w-[76px]' : 'w-[240px]'
        }`}
      >
        <div
          className={`flex h-14 items-center border-b border-border ${
            compact ? 'justify-center px-2' : 'gap-2.5 px-4'
          }`}
        >
          <img
            src="/icons/favicon.svg"
            alt=""
            className="h-8 w-8 shrink-0 rounded-lg"
            width={32}
            height={32}
          />
          {!compact ? (
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold tracking-tight text-text">Бюджет</div>
            </div>
          ) : null}
        </div>

        <nav aria-label="Навигация" className="scroll-pane flex-1 space-y-1 p-2.5">
          {SIDEBAR_NAV.map((item) => {
            const Icon = item.icon;
            const itemBadge =
              item.to === '/games'
                ? gamesBadgeCount
                : item.to === '/together'
                  ? togetherBadgeCount
                  : 0;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                title={compact ? item.label : undefined}
                className={({ isActive }) =>
                  `no-select flex min-h-[42px] items-center rounded-xl text-sm font-medium transition-colors ${
                    compact ? 'justify-center px-2' : 'gap-3 px-3'
                  } ${
                    isActive
                      ? 'bg-accent-soft text-accent'
                      : 'text-text-secondary hover:bg-surface-subtle hover:text-text'
                  }`
                }
              >
                <span className="relative flex items-center justify-center">
                  <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} />
                  {compact && itemBadge > 0 ? (
                    <span
                      aria-label={`Новых уведомлений: ${itemBadge}`}
                      className="absolute -right-1.5 -top-1 h-2.5 w-2.5 rounded-full bg-expense"
                    />
                  ) : null}
                </span>
                {!compact ? <span className="flex-1 truncate">{item.label}</span> : null}
                {!compact && itemBadge > 0 ? (
                  <span className="rounded-full bg-expense px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white tabular-nums">
                    {itemBadge > 9 ? '9+' : itemBadge}
                  </span>
                ) : null}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-border p-3">
          {health.isError ? (
            <div
              className={`flex items-center rounded-lg bg-expense-soft px-2.5 py-2 text-xs font-medium text-expense ${
                compact ? 'justify-center' : 'gap-2'
              }`}
              title="Нет связи с API"
            >
              <WifiOff className="h-4 w-4 shrink-0" />
              {!compact ? <span>Нет связи</span> : null}
            </div>
          ) : me ? (
            <NavLink
              to="/more"
              className={`no-select flex items-center rounded-xl p-1.5 transition-colors hover:bg-surface-subtle ${
                compact ? 'justify-center' : 'gap-2.5'
              }`}
              title={me.user.name}
            >
              <div className="relative shrink-0">
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold text-white"
                  style={{ backgroundColor: me.user.avatarColor }}
                >
                  {me.user.name.slice(0, 1).toUpperCase()}
                </span>
                <span
                  title={
                    realtimeStatus === 'connected'
                      ? partnerOnline
                        ? 'Синхронизация активна · партнёр в сети'
                        : 'Синхронизация активна'
                      : 'Переподключение...'
                  }
                  className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-surface ${
                    realtimeStatus === 'connected' ? 'bg-income' : 'bg-warning'
                  }`}
                />
              </div>
              {!compact ? (
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-text">{me.user.name}</div>
                  <div className="truncate text-[11px] text-text-muted">
                    {partnerOnline && me.partner ? `${me.partner.name} в сети` : me.user.email}
                  </div>
                </div>
              ) : null}
            </NavLink>
          ) : null}
        </div>
      </aside>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border bg-surface px-6">
          <form onSubmit={handleSearchSubmit} className="relative max-w-md flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
            <input
              ref={searchRef}
              type="search"
              value={searchValue}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Поиск операций..."
              aria-label="Поиск операций"
              className="h-9 w-full rounded-xl border border-border bg-bg pl-9 pr-10 text-base text-text outline-none placeholder:text-text-muted focus:border-accent lg:text-sm"
            />
            <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-border bg-surface px-1.5 py-0.5 text-[11px] text-text-muted lg:inline-block">
              /
            </kbd>
          </form>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={cycleTheme}
              title={`Тема: ${THEME_LABELS[theme]} (нажмите для смены)`}
              className="no-select inline-flex h-9 items-center gap-2 rounded-xl border border-border bg-bg px-3 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text"
            >
              <ThemeIcon className="h-4 w-4" />
              <span className="hidden lg:inline">{THEME_LABELS[theme]}</span>
            </button>

            <button
              type="button"
              onClick={onQuickAdd}
              className="no-select inline-flex h-9 items-center gap-2 rounded-xl bg-accent px-3.5 text-sm font-medium text-accent-fg transition-opacity hover:opacity-95 active:opacity-90"
            >
              <Plus className="h-4 w-4" />
              <span>Новая операция</span>
              <kbd className="hidden rounded bg-white/15 px-1.5 py-0.5 text-[11px] font-normal lg:inline-block">
                N
              </kbd>
            </button>
          </div>
        </header>

        <main className="scroll-pane flex-1">
          <div className="mx-auto max-w-6xl px-6 py-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
