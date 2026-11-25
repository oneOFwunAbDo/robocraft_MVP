import { type ClientToServer, ServerToClient } from '@friday/contracts';
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { API_URL } from './session';

type Listener = (event: ServerToClient) => void;

interface Realtime {
  readonly connected: boolean;
  send(message: ClientToServer): boolean;
  subscribe(listener: Listener): () => void;
}

const RealtimeContext = createContext<Realtime | null>(null);

export const wsUrl = (path: string, token: string) =>
  `${API_URL.replace(/^http/, 'ws')}${path}?token=${encodeURIComponent(token)}`;

/** One chat socket per signed-in tab, reconnecting with backoff. */
export function RealtimeProvider({ token, children }: { token: string; children: ReactNode }) {
  const [connected, setConnected] = useState(false);
  const socket = useRef<WebSocket | null>(null);
  const listeners = useRef(new Set<Listener>());

  useEffect(() => {
    let closed = false;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      const ws = new WebSocket(wsUrl('/ws', token));
      socket.current = ws;
      ws.onopen = () => {
        attempt = 0;
        setConnected(true);
      };
      ws.onmessage = (raw) => {
        const parsed = ServerToClient.safeParse(JSON.parse(String(raw.data)));
        if (!parsed.success) return;
        for (const l of listeners.current) l(parsed.data);
      };
      ws.onclose = () => {
        setConnected(false);
        if (closed) return;
        timer = setTimeout(open, Math.min(10_000, 500 * 2 ** attempt++));
      };
    };
    open();
    return () => {
      closed = true;
      clearTimeout(timer);
      socket.current?.close();
    };
  }, [token]);

  const value = useMemo<Realtime>(
    () => ({
      connected,
      send: (m) => {
        const ws = socket.current;
        if (ws?.readyState !== WebSocket.OPEN) return false;
        ws.send(JSON.stringify(m));
        return true;
      },
      subscribe: (l) => {
        listeners.current.add(l);
        return () => listeners.current.delete(l);
      },
    }),
    [connected],
  );
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime(): Realtime {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error('useRealtime outside RealtimeProvider');
  return ctx;
}

/** Calls `handler` for every server event; the latest handler is always used. */
export function useServerEvents(handler: Listener): void {
  const { subscribe } = useRealtime();
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => subscribe((e) => ref.current(e)), [subscribe]);
}
