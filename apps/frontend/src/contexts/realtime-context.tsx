'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  REALTIME_PATH,
  type RealtimeEvents,
  type UnreadCounts,
} from '@inteflow/shared';
import { getAccessToken, refreshSession } from '@/services/api-client';
import { getPresence, getUnreadCounts } from '@/services/collaboration.api';

/** Realtime events plus "resync": the connection came back, reload data. */
type Events = RealtimeEvents & { resync: () => void };
type EventName = keyof Events;
type Listener = (payload: unknown) => void;

interface RealtimeContextValue {
  counts: UnreadCounts;
  refreshCounts: () => void;
  subscribe: (event: EventName, listener: Listener) => () => void;
  /** People with the app open right now. */
  online: ReadonlySet<string>;
}

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

const EMPTY: UnreadCounts = { notifications: 0, messages: 0, announcements: 0 };

/** Events that never change an unread badge: no need to re-count. */
const NO_COUNT_CHANGE = new Set([
  'typing',
  'presence:update',
  'message:reactions',
]);

/**
 * One Socket.IO connection per signed-in tab. The server only pushes; all
 * changes still go through the API. The connection uses the in-memory access
 * token and reconnects with a fresh one when the server closes it.
 */
export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const [counts, setCounts] = useState<UnreadCounts>(EMPTY);
  const [online, setOnline] = useState<ReadonlySet<string>>(new Set());
  const listeners = useRef(new Map<EventName, Set<Listener>>());
  const countsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshCounts = useCallback(() => {
    if (countsTimer.current) clearTimeout(countsTimer.current);
    countsTimer.current = setTimeout(() => {
      getUnreadCounts()
        .then(setCounts)
        .catch(() => undefined);
    }, 250);
  }, []);

  const emitLocal = useCallback((event: EventName, payload?: unknown) => {
    listeners.current.get(event)?.forEach((listener) => listener(payload));
  }, []);

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_REALTIME_URL || undefined;
    const socket: Socket = io(url ?? '', {
      path: REALTIME_PATH,
      transports: ['websocket'],
      auth: (cb) => cb({ token: getAccessToken() }),
      reconnectionDelayMax: 30_000,
    });
    let connectedAt = 0;
    let quickDrops = 0;
    let retry: ReturnType<typeof setTimeout> | null = null;

    socket.on('connect', () => {
      connectedAt = Date.now();
      refreshCounts();
      getPresence()
        .then((ids) => setOnline(new Set(ids)))
        .catch(() => undefined);
      emitLocal('resync');
    });
    socket.on('disconnect', (reason) => {
      if (reason !== 'io server disconnect') return; // the client retries itself
      // The server closed it (token expired or refused). Reconnect with a
      // fresh token, backing off if it keeps happening.
      const quick = Date.now() - connectedAt < 5000;
      quickDrops = quick ? quickDrops + 1 : 0;
      const delay = Math.min(1000 * 2 ** quickDrops, 60_000);
      retry = setTimeout(async () => {
        if (quickDrops > 0) await refreshSession();
        socket.connect();
      }, delay);
    });
    socket.on('presence:update', ({ userId, online: isOnline }) => {
      setOnline((current) => {
        if (current.has(userId) === isOnline) return current;
        const next = new Set(current);
        if (isOnline) next.add(userId);
        else next.delete(userId);
        return next;
      });
    });
    socket.onAny((event: string, payload: unknown) => {
      emitLocal(event as EventName, payload);
      if (!NO_COUNT_CHANGE.has(event)) refreshCounts();
    });

    refreshCounts();
    return () => {
      if (retry) clearTimeout(retry);
      socket.removeAllListeners();
      socket.close();
    };
  }, [emitLocal, refreshCounts]);

  // Catch up when the tab comes back to the foreground.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshCounts();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refreshCounts]);

  const subscribe = useCallback((event: EventName, listener: Listener) => {
    const set = listeners.current.get(event) ?? new Set();
    set.add(listener);
    listeners.current.set(event, set);
    return () => {
      set.delete(listener);
    };
  }, []);

  const value = useMemo(
    () => ({ counts, refreshCounts, subscribe, online }),
    [counts, refreshCounts, subscribe, online],
  );
  return <RealtimeContext value={value}>{children}</RealtimeContext>;
}

function useRealtimeContext(): RealtimeContextValue {
  const context = useContext(RealtimeContext);
  if (!context) {
    throw new Error('useRealtime must be used inside <RealtimeProvider>');
  }
  return context;
}

/** Unread notifications, messages and announcements for the badges. */
export function useUnreadCounts() {
  const { counts, refreshCounts } = useRealtimeContext();
  return { counts, refreshCounts };
}

/** Whether this person has the app open right now. */
export function useIsOnline(userId: string | null | undefined): boolean {
  const { online } = useRealtimeContext();
  return userId ? online.has(userId) : false;
}

/** Runs the handler for each event of this type while mounted. */
export function useRealtimeEvent<E extends EventName>(
  event: E,
  handler: (...args: Parameters<Events[E]>) => void,
): void {
  const { subscribe } = useRealtimeContext();
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(
    () =>
      subscribe(event, (payload) =>
        (latest.current as (p: unknown) => void)(payload),
      ),
    [event, subscribe],
  );
}
