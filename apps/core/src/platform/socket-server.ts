import { IncomingMessage, Server } from 'node:http';
import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { WebSocket, WebSocketServer } from 'ws';

/** Resolves once the handler has attached its listeners; messages are held until then. */
type Handler = (socket: WebSocket, token: string | null) => Promise<void>;

/**
 * Raw WebSocket endpoints on the HTTP server: /ws for app and web clients, /brain for calls.
 * Browsers can't set headers on WebSockets, so the token comes as ?token=.
 */
@Injectable()
export class SocketServer implements OnApplicationShutdown {
  readonly #log = new Logger('Sockets');
  readonly #wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  readonly #routes = new Map<string, Handler>();
  #heartbeat: NodeJS.Timeout | undefined;

  route(path: string, handler: Handler): void {
    this.#routes.set(path, handler);
  }

  attach(server: Server): void {
    server.on('upgrade', (req: IncomingMessage, socket, head) => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const handler = this.#routes.get(url.pathname);
      if (!handler) return socket.destroy();
      this.#wss.handleUpgrade(req, socket, head, (ws) => {
        const alive = ws as WebSocket & { isAlive?: boolean };
        alive.isAlive = true;
        ws.on('pong', () => {
          alive.isAlive = true;
        });
        // Hold incoming messages until the handler has authenticated and attached its listeners.
        ws.pause();
        handler(ws, url.searchParams.get('token'))
          .then(() => ws.resume())
          .catch((error: unknown) => {
            this.#log.error(`socket ${url.pathname} failed: ${String(error)}`);
            ws.close(1011, 'error');
          });
      });
    });
    this.#heartbeat = setInterval(() => {
      for (const ws of this.#wss.clients as Set<WebSocket & { isAlive?: boolean }>) {
        if (ws.isAlive === false) {
          ws.terminate();
          continue;
        }
        ws.isAlive = false;
        ws.ping();
      }
    }, 30_000);
  }

  onApplicationShutdown(): void {
    clearInterval(this.#heartbeat);
    for (const ws of this.#wss.clients) ws.close(1001, 'shutting down');
    this.#wss.close();
  }
}
