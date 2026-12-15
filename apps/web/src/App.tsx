import { type TransactionDto, type TransactionType } from '@budget/shared';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
import { TransactionFormOverlay } from './components/TransactionFormOverlay';
import { useMeQuery } from './hooks/useAuth';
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

// Lazy-load AnalyticsPage (Chart.js) and GamesPage so initial JS stays well under 200 KB gzip
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'));
const GamesPage = lazy(() => import('./pages/GamesPage'));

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
  const [searchParams, setSearchParams] = useSearchParams();
  const [txOverlayOpen, setTxOverlayOpen] = useState(false);
  const [txInitialType, setTxInitialType] = useState<TransactionType>('expense');
  const [editingTx, setEditingTx] = useState<TransactionDto | null>(null);

  const theme = usePreferencesStore((s) => s.theme);
  const setTheme = usePreferencesStore((s) => s.setTheme);
  const setHapticsEnabled = usePreferencesStore((s) => s.setHapticsEnabled);
  const syncSystemTheme = usePreferencesStore((s) => s.syncSystemTheme);
  const syncedUserIdRef = useRef<string | null>(null);

  // Realtime WebSocket sync (/api/ws) + iOS background recovery when authenticated
  useRealtimeSync(Boolean(meQuery.data));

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
    setTxInitialType(safeType);
    setTxOverlayOpen(true);
  }, []);

  const openEditTransaction = useCallback((tx: TransactionDto) => {
    setEditingTx(tx);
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
        <MobileShell onQuickAdd={openQuickAdd}>{routes}</MobileShell>
      ) : (
        <DesktopShell compact={mode === 'tablet'} onQuickAdd={openQuickAdd}>
          {routes}
        </DesktopShell>
      )}
      <TransactionFormOverlay
        open={txOverlayOpen}
        onOpenChange={setTxOverlayOpen}
        initialType={txInitialType}
        transaction={editingTx}
      />
    </>
  );
}
