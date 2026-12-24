/**
 * Всплывающие уведомления о ходе партнёра в мини-играх и активированном купоне,
 * а также бейджи вкладок «Игры» и «Вместе».
 * При выходе или смене пользователя базовые ref сбрасываются, чтобы не было ложных тостов.
 */
import { type CouponDto, type GamesAttentionItem } from '@budget/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface TurnToastState {
  gameId: string;
  matchId: string;
  label: string;
}

export interface CouponToastState {
  id: string;
  label: string;
}

export function isGameTurnToastSuppressed(params: {
  gameId: string;
  matchId: string;
  pathname: string;
  search?: string;
  activeMatchKey: string | null;
}): boolean {
  const { gameId, matchId, pathname, search = '', activeMatchKey } = params;
  if (pathname === '/games') return true;
  if (pathname === '/together') {
    const tab = new URLSearchParams(search).get('tab');
    if (tab === 'games') return true;
  }
  if (activeMatchKey) {
    return activeMatchKey === `${gameId}:${matchId}`;
  }
  return pathname === `/games/${gameId}`;
}

export function useAppLiveToasts(params: {
  userId: string;
  pathname: string;
  search?: string;
  activeMatchKey: string | null;
  isUnlockedAuth: boolean;
  pendingItems: readonly GamesAttentionItem[] | undefined;
  gamesSuccess: boolean;
  coupons: readonly CouponDto[] | undefined;
  togetherSuccess: boolean;
}) {
  const {
    userId,
    pathname,
    search = '',
    activeMatchKey,
    isUnlockedAuth,
    pendingItems,
    gamesSuccess,
    coupons,
    togetherSuccess,
  } = params;

  const [turnToast, setTurnToast] = useState<TurnToastState | null>(null);
  const [couponToast, setCouponToast] = useState<CouponToastState | null>(null);
  const seenPendingMapRef = useRef<Map<string, number> | null>(null);
  const prevCouponKeyRef = useRef<string | null>(null);

  // Reset baselines and hide stale toasts whenever session ends or user switches
  useEffect(() => {
    seenPendingMapRef.current = null;
    prevCouponKeyRef.current = null;
    setTurnToast(null);
    setCouponToast(null);
  }, [userId]);

  const pendingCoupons = useMemo(
    () => (coupons ?? []).filter((c) => c.fromUserId === userId && c.status === 'redeemed'),
    [coupons, userId],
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
    if (!isUnlockedAuth || !userId) return;
    if (prevCouponKeyRef.current === null) {
      if (togetherSuccess) {
        prevCouponKeyRef.current = latestCouponKey;
      }
      return;
    }

    if (latestCouponKey && latestCouponKey !== prevCouponKeyRef.current) {
      prevCouponKeyRef.current = latestCouponKey;
      if (pathname !== '/together' && latestCouponId) {
        setCouponToast({ id: latestCouponId, label: latestCouponLabel });
      }
    } else if (!latestCouponKey) {
      prevCouponKeyRef.current = '';
    }
  }, [
    isUnlockedAuth,
    userId,
    latestCouponKey,
    latestCouponId,
    latestCouponLabel,
    togetherSuccess,
    pathname,
  ]);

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
    if (!isUnlockedAuth || !userId) return;
    const list = pendingItems ?? [];
    const nextMap = new Map<string, number>();
    for (const item of list) {
      nextMap.set(`${item.gameId}:${item.matchId}`, item.updatedAt);
    }

    if (seenPendingMapRef.current === null) {
      // Initial load: record baseline without firing a toast
      if (gamesSuccess) {
        seenPendingMapRef.current = nextMap;
      }
      return;
    }

    const prevMap = seenPendingMapRef.current;
    seenPendingMapRef.current = nextMap;

    const freshItem = list.find((item) => {
      const key = `${item.gameId}:${item.matchId}`;
      const prevTs = prevMap.get(key);
      if (prevTs !== undefined && prevTs >= item.updatedAt) return false;
      if (!item.isPvp) return false;
      return !isGameTurnToastSuppressed({
        gameId: item.gameId,
        matchId: item.matchId,
        pathname,
        search,
        activeMatchKey,
      });
    });

    if (freshItem) {
      const oppSuffix = freshItem.opponentName ? ` (${freshItem.opponentName})` : '';
      const label = `${freshItem.gameTitle}: ${freshItem.actionLabel}${oppSuffix}`;
      setTurnToast({ gameId: freshItem.gameId, matchId: freshItem.matchId, label });
    }
  }, [isUnlockedAuth, userId, pendingItems, gamesSuccess, pathname, search, activeMatchKey]);

  useEffect(() => {
    if (!turnToast) return;
    if (
      isGameTurnToastSuppressed({
        gameId: turnToast.gameId,
        matchId: turnToast.matchId,
        pathname,
        search,
        activeMatchKey,
      })
    ) {
      setTurnToast(null);
      return;
    }
    // Pause auto-dismiss timer while couponToast visually hides turnToast in App.tsx
    if (couponToast) return;
    const timer = setTimeout(() => setTurnToast(null), 6500);
    return () => clearTimeout(timer);
  }, [turnToast, couponToast, pathname, search, activeMatchKey]);

  const dismissTurnToast = useCallback(() => setTurnToast(null), []);
  const dismissCouponToast = useCallback(() => setCouponToast(null), []);

  return {
    togetherBadgeCount,
    turnToast,
    couponToast,
    dismissTurnToast,
    dismissCouponToast,
  };
}
