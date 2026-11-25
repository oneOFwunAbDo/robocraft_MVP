import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocketServer } from 'ws';
import { ApiError, BrainClient, createApi, RealtimeClient, socketUrl } from './index.js';

const servers: WebSocketServer[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) s.close();
});

function server(onMessage: (ws: import('ws').WebSocket, data: unknown) => void) {
  const wss = new WebSocketServer({ port: 0 });
  servers.push(wss);
  wss.on('connection', (ws) => ws.on('message', (raw) => onMessage(ws, JSON.parse(String(raw)))));
  return `ws://127.0.0.1:${(wss.address() as AddressInfo).port}`;
}

const until = async (check: () => boolean) => {
  for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 10));
  expect(check()).toBe(true);
};

describe('createApi', () => {
  it('sends the bearer token and surfaces API errors', async () => {
    const seen: string[] = [];
    const api = createApi({
      baseUrl: 'http://core',
      getToken: () => 'tok',
      fetch: async (url, init) => {
        seen.push(
          `${init?.method} ${String(url)} ${((init?.headers ?? {}) as Record<string, string>).authorization}`,
        );
        return String(url).endsWith('/me')
          ? Response.json({ tenant: {}, member: {}, defaultThreadId: 'x' })
          : Response.json({ message: 'Approval is Notified, not Confirming' }, { status: 400 });
      },
    });
    await api.me();
    await expect(api.confirm('a')).rejects.toEqual(
      new ApiError(400, 'Approval is Notified, not Confirming'),
    );
    expect(seen[0]).toBe('GET http://core/me Bearer tok');
  });

  it('builds socket URLs', () => {
    expect(socketUrl('https://api.x', '/ws', 'a b')).toBe('wss://api.x/ws?token=a%20b');
  });
});

describe('RealtimeClient', () => {
  it('delivers valid events, ignores junk and reconnects', async () => {
    const wss = new WebSocketServer({ port: 0 });
    servers.push(wss);
    let connections = 0;
    wss.on('connection', (ws) => {
      connections++;
      ws.send('not json');
      ws.send(JSON.stringify({ type: 'nope' }));
      ws.send(JSON.stringify({ type: 'pong' }));
      if (connections === 1) setTimeout(() => ws.close(), 20);
    });
    const url = `ws://127.0.0.1:${(wss.address() as AddressInfo).port}`;
    const client = new RealtimeClient(() => url);
    const events: string[] = [];
    client.subscribe((e) => events.push(e.type));
    client.start();
    await until(() => connections === 2 && events.length === 2);
    expect(events).toEqual(['pong', 'pong']);
    client.stop();
    expect(client.connected).toBe(false);
  });
});

describe('BrainClient', () => {
  it('opens the call, streams turns and cancels the current one', async () => {
    const received: { type: string }[] = [];
    const url = server((ws, data) => {
      const m = data as { type: string; turnId?: string };
      received.push(m);
      if (m.type === 'brain.open') {
        ws.send(JSON.stringify({ type: 'brain.delta', turnId: 'greeting', text: 'Hi' }));
        ws.send(JSON.stringify({ type: 'brain.done', turnId: 'greeting' }));
      }
      if (m.type === 'brain.turn')
        ws.send(JSON.stringify({ type: 'brain.delta', turnId: m.turnId, text: 'Sure' }));
    });
    const deltas: string[] = [];
    const brain = new BrainClient(url, '01a21314-6a8b-75cf-ae15-93e314674fc9', {
      onDelta: (turnId, text) => deltas.push(`${turnId}:${text}`),
    });
    await brain.ready;
    await until(() => deltas.length === 1);
    const id = brain.turn('Yes', 'en');
    await until(() => deltas.length === 2);
    brain.cancel();
    brain.close();
    expect(deltas).toEqual(['greeting:Hi', `${id}:Sure`]);
    await until(() => received.length === 4);
    expect(received.map((m) => m.type)).toEqual([
      'brain.open',
      'brain.turn',
      'brain.cancel',
      'brain.close',
    ]);
  });
});
