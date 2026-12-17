import { type SyncEntity, type WsServerMessage } from '@budget/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { checkForAppUpdate } from '../lib/appUpdate';
import { useRealtimeStore } from '../store/realtime';
import { AUTH_ME_KEY } from './useAuth';

const ENTITY_TO_QUERY_KEYS: Record<SyncEntity, readonly (readonly string[])[]> = {
  accounts: [['accounts']],
  categories: [['categories']],
  transactions: [['transactions'], ['challenges']],
  overview: [['overview']],
  budgets: [['budgets']],
  goals: [['goals']],
  analytics: [['analytics']],
  profile: [AUTH_ME_KEY],
  games: [['games']],
  together: [['together']],
  challenges: [['challenges']],
  purchases: [['purchases']],
  recurring: [['recurring']],
};

/**
 * Maintains an authenticated WebSocket connection to /api/ws with:
 * - Exponential backoff reconnect (1s -> 15s)
 * - App-level ping/pong zombie detection (critical for iOS Safari standalone PWA sleep)
 * - Automatic wake-up recovery on visibilitychange, pageshow, and online events
 *   plus TanStack Query cache invalidation so waking from iOS sleep never shows stale data.
 */
export function useRealtimeSync(enabled: boolean, activeMatchKey: string | null = null): void {
  const qc = useQueryClient();
  const setStatus = useRealtimeStore((s) => s.setStatus);
  const setPartnerPresence = useRealtimeStore((s) => s.setPartnerPresence);
  const reset = useRealtimeStore((s) => s.reset);
  const lastWakeInvalidateRef = useRef<number>(0);
  const activeMatchKeyRef = useRef<string | null>(activeMatchKey);
  activeMatchKeyRef.current = activeMatchKey;
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    const current = socketRef.current;
    if (!enabled || !current || current.readyState !== WebSocket.OPEN) return;
    try {
      current.send(JSON.stringify({ type: 'view', matchKey: activeMatchKey }));
    } catch {
      // ignore
    }
  }, [enabled, activeMatchKey]);

  useEffect(() => {
    if (!enabled) {
      reset();
      return;
    }

    let disposed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
    let pongTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
    let retryAttempt = 0;
    let consecutiveAbnormalCloses = 0;
    let hasConnectedOnce = false;

    const invalidateAllSyncQueries = () => {
      const now = Date.now();
      if (now - lastWakeInvalidateRef.current <= 2_000) return;
      lastWakeInvalidateRef.current = now;

      void qc.invalidateQueries({ queryKey: AUTH_ME_KEY });
      void qc.invalidateQueries({ queryKey: ['overview'] });
      void qc.invalidateQueries({ queryKey: ['accounts'] });
      void qc.invalidateQueries({ queryKey: ['categories'] });
      void qc.invalidateQueries({ queryKey: ['transactions'] });
      void qc.invalidateQueries({ queryKey: ['budgets'] });
      void qc.invalidateQueries({ queryKey: ['goals'] });
      void qc.invalidateQueries({ queryKey: ['analytics'] });
      void qc.invalidateQueries({ queryKey: ['games'] });
      void qc.invalidateQueries({ queryKey: ['together'] });
      void qc.invalidateQueries({ queryKey: ['challenges'] });
      void qc.invalidateQueries({ queryKey: ['purchases'] });
      void qc.invalidateQueries({ queryKey: ['recurring'] });
    };

    const clearTimers = () => {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      if (pongTimeoutTimer) {
        clearTimeout(pongTimeoutTimer);
        pongTimeoutTimer = null;
      }
    };

    const scheduleReconnect = () => {
      if (disposed || reconnectTimer) return;
      const baseDelay = Math.min(15_000, 1000 * 2 ** Math.min(retryAttempt, 4));
      const jitter = Math.floor(Math.random() * 400);
      retryAttempt += 1;
      setStatus('offline');
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, baseDelay + jitter);
    };

    const sendVisibility = () => {
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      try {
        ws.send(
          JSON.stringify({
            type: 'visibility',
            visible: document.visibilityState === 'visible',
          }),
        );
      } catch {
        // ignore
      }
    };

    const sendActiveView = () => {
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      try {
        ws.send(
          JSON.stringify({
            type: 'view',
            matchKey: activeMatchKeyRef.current,
          }),
        );
      } catch {
        // ignore
      }
    };

    const sendAppPing = (timeoutMs = 5_000) => {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        if (!ws || ws.readyState === WebSocket.CLOSED) {
          connect();
        }
        return;
      }
      if (pongTimeoutTimer) clearTimeout(pongTimeoutTimer);
      try {
        ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
        pongTimeoutTimer = setTimeout(() => {
          // Zombie socket (common after iOS background suspension): detach immediately
          // instead of waiting for a slow `onclose`, then reconnect right away.
          if (!ws || disposed) return;
          const stale = ws;
          ws = null;
          if (socketRef.current === stale) {
            socketRef.current = null;
          }
          stale.onopen = null;
          stale.onclose = null;
          stale.onerror = null;
          stale.onmessage = null;
          clearTimers();
          setPartnerPresence(false, null);
          try {
            stale.close();
          } catch {
            // ignore
          }
          connect();
        }, timeoutMs);
      } catch {
        scheduleReconnect();
      }
    };

    const connect = () => {
      if (disposed) return;
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        return;
      }

      clearTimers();
      setStatus('connecting');

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/api/ws`;

      try {
        ws = new WebSocket(url);
      } catch {
        scheduleReconnect();
        return;
      }

      const socket = ws;
      socketRef.current = socket;

      socket.onopen = () => {
        if (disposed || ws !== socket) return;
        const isReconnect = hasConnectedOnce;
        hasConnectedOnce = true;
        retryAttempt = 0;
        consecutiveAbnormalCloses = 0;
        setStatus('connected');
        sendVisibility();
        sendActiveView();

        // Catch up any moves / sync events that happened while socket was disconnected.
        // Skip /api/health inside checkForAppUpdate because invalidating ['health'] already fetches it
        // (and App.tsx reports the updated server version via reportServerVersion).
        if (isReconnect) {
          invalidateAllSyncQueries();
          void qc.invalidateQueries({ queryKey: ['health'] });
          void checkForAppUpdate({ force: true, silent: true, skipHealth: true });
        }

        heartbeatTimer = setInterval(() => {
          sendAppPing(5_000);
        }, 25_000);
      };

      socket.onmessage = (event) => {
        if (disposed) return;
        try {
          const msg = JSON.parse(String(event.data)) as WsServerMessage;
          if (msg.type === 'pong') {
            if (pongTimeoutTimer) {
              clearTimeout(pongTimeoutTimer);
              pongTimeoutTimer = null;
            }
          } else if (msg.type === 'connected') {
            setPartnerPresence(msg.partnerOnline, msg.partnerMatchKey ?? null);
          } else if (msg.type === 'presence') {
            setPartnerPresence(msg.partnerOnline, msg.partnerMatchKey ?? null);
          } else if (msg.type === 'sync') {
            const seen = new Set<string>();
            for (const entity of msg.entities) {
              for (const key of ENTITY_TO_QUERY_KEYS[entity] ?? []) {
                const k = key.join(':');
                if (!seen.has(k)) {
                  seen.add(k);
                  void qc.invalidateQueries({ queryKey: [...key] });
                }
              }
            }
          }
        } catch {
          // ignore malformed messages
        }
      };

      socket.onclose = (event) => {
        if (ws === socket) {
          ws = null;
        }
        if (socketRef.current === socket) {
          socketRef.current = null;
        }
        clearTimers();
        setPartnerPresence(false, null);
        if (disposed) return;

        // 4401: server explicitly revoked this session — refresh auth state immediately instead of reconnecting
        if (event.code === 4401) {
          void qc.invalidateQueries({ queryKey: AUTH_ME_KEY });
          return;
        }

        // Browsers report HTTP 401 during the WS handshake as close code 1006.
        // Re-check auth after repeated abnormal closes while online so an expired session stops retrying forever.
        if (
          event.code === 1006 &&
          !event.wasClean &&
          (typeof navigator === 'undefined' || navigator.onLine)
        ) {
          consecutiveAbnormalCloses += 1;
          if (consecutiveAbnormalCloses === 2 || consecutiveAbnormalCloses % 5 === 0) {
            void qc.invalidateQueries({ queryKey: AUTH_ME_KEY });
          }
        }

        scheduleReconnect();
      };

      socket.onerror = () => {
        // onclose always fires after onerror
      };
    };

    const handleWakeUp = () => {
      if (disposed) return;
      if (document.visibilityState === 'hidden') {
        sendVisibility();
        return;
      }

      // Verify socket liveness immediately (3s timeout for faster iOS recovery)
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        retryAttempt = 0;
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        connect();
      } else {
        sendVisibility();
        sendAppPing(3_000);
      }

      // Shared 2s throttle with socket.onopen avoids double refetch storms on wake+reconnect
      invalidateAllSyncQueries();
    };

    connect();

    document.addEventListener('visibilitychange', handleWakeUp);
    window.addEventListener('pageshow', handleWakeUp);
    window.addEventListener('online', handleWakeUp);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleWakeUp);
      window.removeEventListener('pageshow', handleWakeUp);
      window.removeEventListener('online', handleWakeUp);
      clearTimers();
      if (ws) {
        ws.onclose = null;
        ws.onerror = null;
        ws.onmessage = null;
        ws.close();
        ws = null;
      }
      socketRef.current = null;
      reset();
    };
  }, [enabled, qc, setStatus, setPartnerPresence, reset]);
}
