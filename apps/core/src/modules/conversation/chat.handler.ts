import { ClientToServer, type ServerToClient } from '@friday/contracts';
import { Injectable, Logger } from '@nestjs/common';
import type { WebSocket } from 'ws';
import type { RealtimeHub } from '../../platform/realtime-hub.js';
import type { TenantContext } from '../../platform/tenant-context.js';
import type { AgentRuntime } from '../agent/agent-runtime.service.js';
import type { AuthService } from '../tenancy/auth.guard.js';
import type { ConversationRepository } from './conversation.repository.js';

/** The app/web socket: chat turns in, deltas and live events out (flows.md §1). */
@Injectable()
export class ChatHandler {
  readonly #log = new Logger('Chat');

  constructor(
    private readonly auth: AuthService,
    private readonly hub: RealtimeHub,
    private readonly agent: AgentRuntime,
    private readonly threads: ConversationRepository,
    private readonly tenant: TenantContext,
  ) {}

  async handle(socket: WebSocket, token: string | null): Promise<void> {
    const principal = await this.auth.authenticate(token);
    if (!principal) return socket.close(4401, 'unauthorized');
    const scope = { tenantId: principal.tenant.id, memberId: principal.member.id };
    const memberId = principal.member.id;
    const send = (m: ServerToClient) =>
      socket.readyState === socket.OPEN && socket.send(JSON.stringify(m));
    const active = new Map<string, AbortController>();

    this.hub.add(memberId, socket);
    socket.on('close', () => {
      this.hub.remove(memberId, socket);
      for (const c of active.values()) c.abort();
    });
    send({ type: 'ready', memberId });

    socket.on('message', (raw) => {
      let msg: ClientToServer;
      try {
        msg = ClientToServer.parse(JSON.parse(String(raw)));
      } catch {
        return send({ type: 'error', code: 'bad_message', message: 'Invalid message' });
      }
      if (msg.type === 'ping') return send({ type: 'pong' });
      if (msg.type === 'message.cancel') return active.get(msg.threadId)?.abort();

      const { threadId, text, clientMessageId } = msg;
      if (active.has(threadId))
        return send({ type: 'error', code: 'busy', message: 'Friday is still answering' });
      const controller = new AbortController();
      active.set(threadId, controller);
      void this.tenant
        .run(scope, async () => {
          const owner = await this.threads.threadOwner(threadId);
          if (!owner || owner.memberId !== memberId)
            return send({ type: 'error', code: 'forbidden', message: 'Not your thread' });
          const { reply } = await this.agent.chat(
            memberId,
            threadId,
            text,
            (messageId, delta) => send({ type: 'message.delta', threadId, messageId, text: delta }),
            controller.signal,
            (user) => send({ type: 'message.accepted', clientMessageId, message: user }),
          );
          send({ type: 'message.done', threadId, message: reply });
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) {
            this.#log.error(`chat failed: ${error instanceof Error ? error.stack : String(error)}`);
            send({
              type: 'error',
              code: 'chat_failed',
              message: 'Friday could not answer. Try again.',
            });
          }
        })
        .finally(() => active.delete(threadId));
    });
  }
}
