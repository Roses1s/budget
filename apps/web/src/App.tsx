import { type TransactionDto, type TransactionType } from '@budget/shared';
import { Ship, X } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { TransactionFormOverlay, type TransactionDraft } from './components/TransactionFormOverlay';
import { useMeQuery } from './hooks/useAuth';
import { useGamesAttentionQuery } from './hooks/useGamesAttention';
import { useLayoutMode } from './hooks/useLayoutMode';
import { useRealtimeSync } from './hooks/useRealtimeSync';
import { DesktopShell } from './layouts/DesktopShell';
import { MobileShell } from './layouts/MobileShell';
import { AccountsPage } from './pages/AccountsPage';
import { BudgetPage } from './pages/BudgetPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { GoalsPage } from './pages/GoalsPage';
import { LoginPage } from './pages/LoginPage';
import { MorePage } from './pages/MorePage';
import { OverviewPage } from './pages/OverviewPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { applyThemeToDom, usePreferencesStore } from './store/preferences';

// Lazy-load AnalyticsPage (Chart.js), GamesPage, and TogetherPage so initial JS stays well under 200 KB gzip
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'));
const GamesPage = lazy(() => import('./pages/GamesPage'));
const TogetherPage = lazy(() => import('./pages/TogetherPage'));

function LazyFallback() {
  return (
    <div className="space-y-4">
      <div className="h-12 animate-pulse rounded-2xl border border-border bg-surface" />
      <div className="h-64 animate-pulse rounded-2xl border border-border bg-surface" />
    </div>
  );
}

export function App() {
  const mode = useLayoutMode();
  const meQuery = useMeQuery();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [txOverlayOpen, setTxOverlayOpen] = useState(false);
  const [txInitialType, setTxInitialType] = useState<TransactionType>('expense');
  const [txInitialDraft, setTxInitialDraft] = useState<TransactionDraft | null>(null);
  const [editingTx, setEditingTx] = useState<TransactionDto | null>(null);
  const [turnToast, setTurnToast] = useState<{
    matchId: string;
    label: string;
  } | null>(null);

  const theme = usePreferencesStore((s) => s.theme);
  const setTheme = usePreferencesStore((s) => s.setTheme);
  const setHapticsEnabled = usePreferencesStore((s) => s.setHapticsEnabled);
  const syncSystemTheme = usePreferencesStore((s) => s.syncSystemTheme);
  const syncedUserIdRef = useRef<string | null>(null);
  const prevPendingKeyRef = useRef<string | null>(null);

  // Realtime WebSocket sync (/api/ws) + iOS background recovery when authenticated
  useRealtimeSync(Boolean(meQuery.data));

  // Lightweight games badge + incoming PvP turn toast
  const gamesAttention = useGamesAttentionQuery(Boolean(meQuery.data));
  const gamesBadgeCount = gamesAttention.data?.pendingCount ?? 0;

  useEffect(() => {
    const pending = gamesAttention.data?.pendingMatch ?? null;
    const key = pending ? `${pending.id}:${pending.updatedAt}` : '';
    const isOnGames = pathname === '/games' || pathname.startsWith('/games/');

    if (prevPendingKeyRef.current === null) {
      // Initial load: record baseline without firing a toast
      if (gamesAttention.isSuccess) {
        prevPendingKeyRef.current = key;
      }
      return;
    }

    if (key && key !== prevPendingKeyRef.current) {
      prevPendingKeyRef.current = key;
      if (!isOnGames && pending && pending.mode === 'pvp') {
        const label = pending.needsMySetup
          ? `${pending.opponentName} приглашает в Морской бой`
          : `Ваш ход в Морском бое (${pending.opponentName})`;
        setTurnToast({ matchId: pending.id, label });
      }
    } else if (!key) {
      prevPendingKeyRef.current = '';
    }
  }, [gamesAttention.data, gamesAttention.isSuccess, pathname]);

  useEffect(() => {
    if (!turnToast) return;
    if (pathname === '/games' || pathname.startsWith('/games/')) {
      setTurnToast(null);
      return;
    }
    const timer = setTimeout(() => setTurnToast(null), 6500);
    return () => clearTimeout(timer);
  }, [turnToast, pathname]);

  // Sync DOM attributes & theme-color
  useEffect(() => {
    applyThemeToDom(theme);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => syncSystemTheme();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme, syncSystemTheme]);

  // Once user logs in, pull saved theme & haptics preference from their profile once
  useEffect(() => {
    const user = meQuery.data?.user;
    if (user && syncedUserIdRef.current !== user.id) {
      syncedUserIdRef.current = user.id;
      setTheme(user.theme);
      setHapticsEnabled(user.hapticsEnabled);
    } else if (!user) {
      syncedUserIdRef.current = null;
    }
  }, [meQuery.data, setTheme, setHapticsEnabled]);

  // Support PWA manifest shortcuts: /transactions?new=expense | ?new=income
  useEffect(() => {
    if (!meQuery.data) return;
    const newParam = searchParams.get('new');
    if (newParam === 'expense' || newParam === 'income' || newParam === 'transfer') {
      setEditingTx(null);
      setTxInitialType(newParam);
      setTxOverlayOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  }, [meQuery.data, searchParams, setSearchParams]);

  const openQuickAdd = useCallback((type?: TransactionType) => {
    const safeType: TransactionType =
      type === 'income' || type === 'transfer' || type === 'expense' ? type : 'expense';
    setEditingTx(null);
    setTxInitialDraft(null);
    setTxInitialType(safeType);
    setTxOverlayOpen(true);
  }, []);

  const openExpenseWithDraft = useCallback((draft: TransactionDraft) => {
    setEditingTx(null);
    setTxInitialDraft(draft);
    setTxInitialType('expense');
    setTxOverlayOpen(true);
  }, []);

  const openEditTransaction = useCallback((tx: TransactionDto) => {
    setEditingTx(tx);
    setTxInitialDraft(null);
    setTxInitialType(tx.type);
    setTxOverlayOpen(true);
  }, []);

  if (meQuery.isLoading) {
    return (
      <div className="flex h-[100dvh] w-full items-center justify-center bg-bg text-sm text-text-muted">
        Загрузка...
      </div>
    );
  }

  if (!meQuery.data) {
    return <LoginPage />;
  }

  const routes = (
    <Routes>
      <Route
        path="/"
        element={<OverviewPage onEditTransaction={openEditTransaction} onQuickAdd={openQuickAdd} />}
      />
      <Route
        path="/transactions"
        element={<TransactionsPage onEditTransaction={openEditTransaction} />}
      />
      <Route path="/accounts" element={<AccountsPage />} />
      <Route path="/categories" element={<CategoriesPage />} />
      <Route path="/budget" element={<BudgetPage />} />
      <Route path="/goals" element={<GoalsPage />} />
      <Route
        path="/analytics"
        element={
          <Suspense fallback={<LazyFallback />}>
            <AnalyticsPage />
          </Suspense>
        }
      />
      <Route
        path="/together"
        element={
          <Suspense fallback={<LazyFallback />}>
            <TogetherPage
              onRecordShoppingExpense={openExpenseWithDraft}
              gamesBadgeCount={gamesBadgeCount}
            />
          </Suspense>
        }
      />
      <Route
        path="/games"
        element={
          <Suspense fallback={<LazyFallback />}>
            <GamesPage />
          </Suspense>
        }
      />
      <Route
        path="/games/:gameId"
        element={
          <Suspense fallback={<LazyFallback />}>
            <GamesPage />
          </Suspense>
        }
      />
      <Route path="/more" element={<MorePage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );

  return (
    <>
      {mode === 'mobile' ? (
        <MobileShell onQuickAdd={openQuickAdd} gamesBadgeCount={gamesBadgeCount}>
          {routes}
        </MobileShell>
      ) : (
        <DesktopShell
          compact={mode === 'tablet'}
          onQuickAdd={openQuickAdd}
          gamesBadgeCount={gamesBadgeCount}
        >
          {routes}
        </DesktopShell>
      )}
      {turnToast ? (
        <div
          role="status"
          className="animate-fade-in fixed left-1/2 top-3 z-50 flex w-[calc(100%-24px)] max-w-md -translate-x-1/2 items-center justify-between gap-2 rounded-2xl border border-accent/40 bg-surface-elevated px-3.5 py-2.5 shadow-lg"
          style={{ marginTop: 'env(safe-area-inset-top, 0px)' }}
        >
          <button
            type="button"
            onClick={() => {
              const targetId = turnToast.matchId;
              setTurnToast(null);
              navigate(`/games/battleship?match=${targetId}`);
            }}
            className="no-select flex min-w-0 flex-1 items-center gap-2.5 text-left"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <Ship className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-semibold text-text">
                {turnToast.label}
              </span>
              <span className="block text-[11px] text-accent">Перейти к партии</span>
            </span>
          </button>
          <button
            type="button"
            aria-label="Скрыть уведомление"
            onClick={() => setTurnToast(null)}
            className="no-select flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}
      <TransactionFormOverlay
        open={txOverlayOpen}
        onOpenChange={setTxOverlayOpen}
        initialType={txInitialType}
        initialDraft={txInitialDraft}
        transaction={editingTx}
      />
    </>
  );
}
