import { type TransactionDto, type TransactionType } from '@budget/shared';
import { Gamepad2, Lock, Ticket, X } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { AppLockScreen } from './components/AppLockScreen';
import { FridgeNoteBanner } from './components/FridgeNoteBanner';
import { TransactionFormOverlay, type TransactionDraft } from './components/TransactionFormOverlay';
import { UpdateBanner } from './components/UpdateBanner';
import { useMeQuery } from './hooks/useAuth';
import { useGamesAttentionQuery } from './hooks/useGamesAttention';
import { useHealthQuery } from './hooks/useHealth';
import { useLayoutMode } from './hooks/useLayoutMode';
import { usePushAutoSync } from './hooks/usePush';
import { useRealtimeSync } from './hooks/useRealtimeSync';
import { useTogetherQuery } from './hooks/useTogether';
import { initAppUpdateWatcher, reportServerVersion } from './lib/appUpdate';
import { isMobileBiometricSupported, setConfiguredBiometricOnDevice } from './lib/webauthn';
import { DesktopShell } from './layouts/DesktopShell';
import { MobileShell } from './layouts/MobileShell';
import { LoginPage } from './pages/LoginPage';
import { OverviewPage } from './pages/OverviewPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { appLockTimeoutToMs, useAppLockStore } from './store/appLock';
import { applyThemeToDom, usePreferencesStore } from './store/preferences';

// Keep Home (OverviewPage) & TransactionsPage eager; lazy-load secondary screens so initial JS stays super lean
const AccountsPage = lazy(() =>
  import('./pages/AccountsPage').then((m) => ({ default: m.AccountsPage })),
);
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'));
const BudgetPage = lazy(() =>
  import('./pages/BudgetPage').then((m) => ({ default: m.BudgetPage })),
);
const CategoriesPage = lazy(() =>
  import('./pages/CategoriesPage').then((m) => ({ default: m.CategoriesPage })),
);
const FaqPage = lazy(() => import('./pages/FaqPage'));
const GamesPage = lazy(() => import('./pages/GamesPage'));
const GoalsPage = lazy(() => import('./pages/GoalsPage').then((m) => ({ default: m.GoalsPage })));
const MorePage = lazy(() => import('./pages/MorePage').then((m) => ({ default: m.MorePage })));
const ProfileSecurityPage = lazy(() => import('./pages/ProfileSecurityPage'));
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
  const healthQuery = useHealthQuery();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [txOverlayOpen, setTxOverlayOpen] = useState(false);
  const [txInitialType, setTxInitialType] = useState<TransactionType>('expense');
  const [txInitialDraft, setTxInitialDraft] = useState<TransactionDraft | null>(null);
  const [editingTx, setEditingTx] = useState<TransactionDto | null>(null);
  const [turnToast, setTurnToast] = useState<{
    gameId: string;
    matchId: string;
    label: string;
  } | null>(null);
  const [couponToast, setCouponToast] = useState<{
    id: string;
    label: string;
  } | null>(null);

  const theme = usePreferencesStore((s) => s.theme);
  const setTheme = usePreferencesStore((s) => s.setTheme);
  const setHapticsEnabled = usePreferencesStore((s) => s.setHapticsEnabled);
  const syncSystemTheme = usePreferencesStore((s) => s.syncSystemTheme);
  const lockTimeout = useAppLockStore((s) => s.timeout);
  const isAppLocked = useAppLockStore((s) => s.locked);
  const privacyCurtain = useAppLockStore((s) => s.privacyCurtain);
  const unlockedThisMount = useAppLockStore((s) => s.unlockedThisMount);
  const unlockApp = useAppLockStore((s) => s.unlock);
  const syncedUserIdRef = useRef<string | null>(null);
  const prevPendingKeyRef = useRef<string | null>(null);
  const prevCouponKeyRef = useRef<string | null>(null);

  const canBiometricHere = isMobileBiometricSupported();
  const hasLockMethod = Boolean(
    meQuery.data &&
    (meQuery.data.user.hasPin || (canBiometricHere && meQuery.data.user.passkeyCount > 0)),
  );
  const requiresColdStartLock = hasLockMethod && lockTimeout !== 'off' && !unlockedThisMount;
  const effectiveLocked = hasLockMethod && (isAppLocked || requiresColdStartLock);
  const isUnlockedAuth = Boolean(meQuery.data) && !effectiveLocked;

  // Keep per-device configured biometric flag aligned with server passkeyCount
  const passkeyCount = meQuery.data?.user.passkeyCount;
  useEffect(() => {
    if (typeof passkeyCount !== 'number') return;
    setConfiguredBiometricOnDevice(passkeyCount > 0);
  }, [passkeyCount]);

  // App Lock background timer + privacy curtain for OS app switcher (including iOS Safari pagehide/pageshow)
  useEffect(() => {
    if (!hasLockMethod || lockTimeout === 'off') {
      useAppLockStore.getState().setPrivacyCurtain(false);
      return;
    }

    const markHidden = () => {
      const store = useAppLockStore.getState();
      if (store.activeWebAuthnCount > 0) return;
      if (store.hiddenAt === null) {
        store.setHiddenAt(Date.now());
      }
      store.setPrivacyCurtain(true);
    };

    const markVisible = () => {
      const store = useAppLockStore.getState();
      store.setPrivacyCurtain(false);
      if (store.activeWebAuthnCount > 0) {
        store.setHiddenAt(null);
        return;
      }
      const ms = appLockTimeoutToMs(store.timeout);
      if (ms !== null && store.hiddenAt !== null && Date.now() - store.hiddenAt >= ms) {
        store.lockNow();
      }
      store.setHiddenAt(null);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        markHidden();
      } else if (document.visibilityState === 'visible') {
        markVisible();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', markHidden);
    window.addEventListener('pageshow', markVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', markHidden);
      window.removeEventListener('pageshow', markVisible);
    };
  }, [hasLockMethod, lockTimeout]);

  // Realtime WebSocket sync (/api/ws) + iOS background recovery ONLY when authenticated AND unlocked
  useRealtimeSync(isUnlockedAuth);

  // Keep existing browser Web Push subscription synced with backend
  usePushAutoSync(isUnlockedAuth);

  // Handle smooth in-app navigation when user taps a push notification while PWA is open
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null;
      if (
        data?.type === 'PUSH_NAVIGATE' &&
        typeof data.url === 'string' &&
        data.url.startsWith('/')
      ) {
        navigate(data.url);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    };
  }, [navigate]);

  // Lightweight games badge + incoming PvP turn toast (disabled while locked)
  const gamesAttention = useGamesAttentionQuery(isUnlockedAuth);
  const gamesBadgeCount = gamesAttention.data?.pendingCount ?? 0;

  // Together badge & live toast when partner redeems a gifted coupon (disabled while locked)
  const togetherQuery = useTogetherQuery(isUnlockedAuth);
  const myUserId = meQuery.data?.user.id ?? '';
  const pendingCoupons = useMemo(
    () =>
      (togetherQuery.data?.coupons ?? []).filter(
        (c) => c.fromUserId === myUserId && c.status === 'redeemed',
      ),
    [togetherQuery.data?.coupons, myUserId],
  );
  const togetherBadgeCount = pendingCoupons.length;
  const latestPendingCoupon = pendingCoupons[0] ?? null;
  const latestCouponKey = latestPendingCoupon
    ? `${latestPendingCoupon.id}:${latestPendingCoupon.redeemedAt ?? latestPendingCoupon.updatedAt}`
    : '';
  const latestCouponId = latestPendingCoupon?.id ?? '';
  const latestCouponLabel = latestPendingCoupon
    ? `${latestPendingCoupon.toUserName} активировал(а) купон: ${latestPendingCoupon.title}`
    : '';

  useEffect(() => {
    if (prevCouponKeyRef.current === null) {
      if (togetherQuery.isSuccess) {
        prevCouponKeyRef.current = latestCouponKey;
      }
      return;
    }

    if (latestCouponKey && latestCouponKey !== prevCouponKeyRef.current) {
      prevCouponKeyRef.current = latestCouponKey;
      if (pathname !== '/together' && latestCouponId) {
        setCouponToast({
          id: latestCouponId,
          label: latestCouponLabel,
        });
      }
    } else if (!latestCouponKey) {
      prevCouponKeyRef.current = '';
    }
  }, [latestCouponKey, latestCouponId, latestCouponLabel, togetherQuery.isSuccess, pathname]);

  useEffect(() => {
    if (!couponToast) return;
    if (pathname === '/together') {
      setCouponToast(null);
      return;
    }
    const timer = setTimeout(() => setCouponToast(null), 7000);
    return () => clearTimeout(timer);
  }, [couponToast, pathname]);

  useEffect(() => {
    const pending = gamesAttention.data?.pendingItem ?? null;
    const key = pending ? `${pending.gameId}:${pending.matchId}:${pending.updatedAt}` : '';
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
      if (!isOnGames && pending && pending.opponentName) {
        const label = `${pending.gameTitle}: ${pending.actionLabel} (${pending.opponentName})`;
        setTurnToast({ gameId: pending.gameId, matchId: pending.matchId, label });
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
    if (!isUnlockedAuth) return;
    const newParam = searchParams.get('new');
    if (newParam === 'expense' || newParam === 'income' || newParam === 'transfer') {
      setEditingTx(null);
      setTxInitialType(newParam);
      setTxOverlayOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  }, [isUnlockedAuth, searchParams, setSearchParams]);

  const openQuickAdd = useCallback(
    (type?: TransactionType) => {
      const safeType: TransactionType =
        type === 'income' || type === 'transfer' || type === 'expense' ? type : 'expense';
      const activeOverviewAccountId =
        pathname === '/' ? usePreferencesStore.getState().overviewAccountId : null;
      setEditingTx(null);
      setTxInitialDraft(activeOverviewAccountId ? { accountId: activeOverviewAccountId } : null);
      setTxInitialType(safeType);
      setTxOverlayOpen(true);
    },
    [pathname],
  );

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

  useEffect(() => {
    initAppUpdateWatcher();
  }, []);

  useEffect(() => {
    if (healthQuery.data?.version) {
      reportServerVersion(healthQuery.data.version);
    }
  }, [healthQuery.data?.version]);

  if (meQuery.isLoading) {
    return (
      <div className="flex h-[100dvh] w-full items-center justify-center bg-bg text-sm text-text-muted">
        Загрузка...
      </div>
    );
  }

  if (meQuery.isError && !meQuery.data) {
    return (
      <div className="safe-pt safe-pb safe-px flex h-[100dvh] w-full flex-col items-center justify-center gap-4 bg-bg text-center text-text [--safe-px-extra:1.5rem]">
        <div className="max-w-xs space-y-1.5">
          <div className="text-base font-semibold">Нет связи с сервером</div>
          <p className="text-xs text-text-muted">
            Проверьте интернет и попробуйте снова — ваш вход сохранён.
          </p>
        </div>
        <button
          type="button"
          disabled={meQuery.isFetching}
          onClick={() => void meQuery.refetch()}
          className="no-select inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-medium text-accent-fg active:opacity-90 disabled:opacity-60"
        >
          {meQuery.isFetching ? (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-accent-fg border-t-transparent" />
          ) : null}
          <span>{meQuery.isFetching ? 'Подключаемся…' : 'Повторить'}</span>
        </button>
      </div>
    );
  }

  if (!meQuery.data) {
    return (
      <>
        <LoginPage />
        <div
          className="pointer-events-none fixed left-1/2 top-3 z-50 flex w-[calc(100%-24px)] max-w-md -translate-x-1/2 flex-col gap-2"
          style={{ marginTop: 'env(safe-area-inset-top, 0px)' }}
        >
          <UpdateBanner />
        </div>
      </>
    );
  }

  if (effectiveLocked) {
    return <AppLockScreen user={meQuery.data.user} onUnlocked={unlockApp} />;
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
      <Route
        path="/accounts"
        element={
          <Suspense fallback={<LazyFallback />}>
            <AccountsPage />
          </Suspense>
        }
      />
      <Route
        path="/categories"
        element={
          <Suspense fallback={<LazyFallback />}>
            <CategoriesPage />
          </Suspense>
        }
      />
      <Route
        path="/budget"
        element={
          <Suspense fallback={<LazyFallback />}>
            <BudgetPage onRecordPurchaseExpense={openExpenseWithDraft} />
          </Suspense>
        }
      />
      <Route
        path="/goals"
        element={
          <Suspense fallback={<LazyFallback />}>
            <GoalsPage />
          </Suspense>
        }
      />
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
      <Route
        path="/faq"
        element={
          <Suspense fallback={<LazyFallback />}>
            <FaqPage />
          </Suspense>
        }
      />
      <Route
        path="/more"
        element={
          <Suspense fallback={<LazyFallback />}>
            <MorePage />
          </Suspense>
        }
      />
      <Route
        path="/more/profile"
        element={
          <Suspense fallback={<LazyFallback />}>
            <ProfileSecurityPage />
          </Suspense>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );

  return (
    <>
      {mode === 'mobile' ? (
        <MobileShell
          onQuickAdd={openQuickAdd}
          gamesBadgeCount={gamesBadgeCount + togetherBadgeCount}
        >
          {routes}
        </MobileShell>
      ) : (
        <DesktopShell
          compact={mode === 'tablet'}
          onQuickAdd={openQuickAdd}
          gamesBadgeCount={gamesBadgeCount}
          togetherBadgeCount={togetherBadgeCount}
        >
          {routes}
        </DesktopShell>
      )}
      <div
        className="pointer-events-none fixed left-1/2 top-3 z-50 flex w-[calc(100%-24px)] max-w-md -translate-x-1/2 flex-col gap-2"
        style={{ marginTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <UpdateBanner />
        <FridgeNoteBanner note={togetherQuery.data?.currentNote ?? null} />
        {couponToast ? (
          <div
            role="status"
            className="animate-fade-in pointer-events-auto flex w-full items-center justify-between gap-2 rounded-2xl border border-expense/45 bg-surface-elevated px-3.5 py-2.5 shadow-lg"
          >
            <button
              type="button"
              onClick={() => {
                setCouponToast(null);
                navigate('/together?tab=coupons');
              }}
              className="no-select flex min-w-0 flex-1 items-center gap-2.5 text-left"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-expense-soft text-expense">
                <Ticket className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-semibold text-text">
                  {couponToast.label}
                </span>
                <span className="block text-[11px] text-expense">Открыть купоны</span>
              </span>
            </button>
            <button
              type="button"
              aria-label="Скрыть уведомление"
              onClick={() => setCouponToast(null)}
              className="no-select flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : null}
        {!couponToast && turnToast ? (
          <div
            role="status"
            className="animate-fade-in pointer-events-auto flex w-full items-center justify-between gap-2 rounded-2xl border border-accent/40 bg-surface-elevated px-3.5 py-2.5 shadow-lg"
          >
            <button
              type="button"
              onClick={() => {
                const targetGameId = turnToast.gameId;
                const targetMatchId = turnToast.matchId;
                setTurnToast(null);
                navigate(
                  targetGameId === 'battleship' || targetGameId === 'uno-deluxe'
                    ? `/games/${targetGameId}?match=${targetMatchId}`
                    : `/games/${targetGameId}`,
                );
              }}
              className="no-select flex min-w-0 flex-1 items-center gap-2.5 text-left"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <Gamepad2 className="h-4 w-4" />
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
      </div>
      <TransactionFormOverlay
        open={txOverlayOpen}
        onOpenChange={setTxOverlayOpen}
        initialType={txInitialType}
        initialDraft={txInitialDraft}
        transaction={editingTx}
      />
      {/* Render privacy curtain ABOVE the app tree without unmounting open forms or game state */}
      {privacyCurtain ? (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-2 bg-bg text-text-muted"
        >
          <Lock className="h-7 w-7 text-accent" />
          <span className="text-xs font-medium">Таня и Ваня</span>
        </div>
      ) : null}
    </>
  );
}
