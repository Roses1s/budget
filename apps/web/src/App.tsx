import { type TransactionDto, type TransactionType } from '@budget/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
import { TransactionFormOverlay } from './components/TransactionFormOverlay';
import { useMeQuery } from './hooks/useAuth';
import { useLayoutMode } from './hooks/useLayoutMode';
import { DesktopShell } from './layouts/DesktopShell';
import { MobileShell } from './layouts/MobileShell';
import { AccountsPage } from './pages/AccountsPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { LoginPage } from './pages/LoginPage';
import { MorePage } from './pages/MorePage';
import { OverviewPage } from './pages/OverviewPage';
import { PlaceholderPage } from './pages/PlaceholderPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { applyThemeToDom, usePreferencesStore } from './store/preferences';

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

  const openQuickAdd = useCallback(() => {
    setEditingTx(null);
    setTxInitialType('expense');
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
      <Route
        path="/budget"
        element={
          <PlaceholderPage
            title="Бюджеты (лимиты)"
            subtitle="Месячные лимиты по категориям с прогресс-барами (<80% зелёный, 80–100% янтарный, >100% красный) и копированием с прошлого месяца появятся на Этапе 4."
            stage="Этап 4"
            icon="budget"
          />
        }
      />
      <Route
        path="/goals"
        element={
          <PlaceholderPage
            title="Цели (накопления)"
            subtitle="Трекер общих целей с целевой суммой, прогрессом и историей пополнений/снятий от каждого участника появится на Этапе 4."
            stage="Этап 4"
            icon="goals"
          />
        }
      />
      <Route
        path="/analytics"
        element={
          <PlaceholderPage
            title="Аналитика"
            subtitle="Доходы vs расходы за месяц, структура по категориям и динамика за 6 месяцев на лёгких графиках Chart.js появятся на Этапе 4."
            stage="Этап 4"
            icon="analytics"
          />
        }
      />
      <Route
        path="/games"
        element={
          <PlaceholderPage
            title="Мини-игры"
            subtitle="Модульный раздел игр и «Морской бой» (против бота и онлайн друг с другом через WebSocket) появятся на Этапе 5."
            stage="Этап 5"
            icon="games"
          />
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
