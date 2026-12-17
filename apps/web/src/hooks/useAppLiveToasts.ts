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

export function useAppLiveToasts(params: {
  userId: string;
  pathname: string;
  isUnlockedAuth: boolean;
  pendingItem: GamesAttentionItem | null;
  gamesSuccess: boolean;
  coupons: readonly CouponDto[] | undefined;
  togetherSuccess: boolean;
}) {
  const { userId, pathname, isUnlockedAuth, pendingItem, gamesSuccess, coupons, togetherSuccess } =
    params;

  const [turnToast, setTurnToast] = useState<TurnToastState | null>(null);
  const [couponToast, setCouponToast] = useState<CouponToastState | null>(null);
  const prevPendingKeyRef = useRef<string | null>(null);
  const prevCouponKeyRef = useRef<string | null>(null);

  // Reset baselines and hide stale toasts whenever session ends or user switches
  useEffect(() => {
    prevPendingKeyRef.current = null;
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
    const key = pendingItem
      ? `${pendingItem.gameId}:${pendingItem.matchId}:${pendingItem.updatedAt}`
      : '';
    const isOnGames = pathname === '/games' || pathname.startsWith('/games/');

    if (prevPendingKeyRef.current === null) {
      // Initial load: record baseline without firing a toast
      if (gamesSuccess) {
        prevPendingKeyRef.current = key;
      }
      return;
    }

    if (key && key !== prevPendingKeyRef.current) {
      prevPendingKeyRef.current = key;
      if (!isOnGames && pendingItem && pendingItem.opponentName) {
        const label = `${pendingItem.gameTitle}: ${pendingItem.actionLabel} (${pendingItem.opponentName})`;
        setTurnToast({ gameId: pendingItem.gameId, matchId: pendingItem.matchId, label });
      }
    } else if (!key) {
      prevPendingKeyRef.current = '';
    }
  }, [isUnlockedAuth, userId, pendingItem, gamesSuccess, pathname]);

  useEffect(() => {
    if (!turnToast) return;
    if (pathname === '/games' || pathname.startsWith('/games/')) {
      setTurnToast(null);
      return;
    }
    const timer = setTimeout(() => setTurnToast(null), 6500);
    return () => clearTimeout(timer);
  }, [turnToast, pathname]);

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
