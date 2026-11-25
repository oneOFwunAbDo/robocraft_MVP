import { z } from 'zod';

/** WebSocket events between app/web clients and core (docs/architecture/flows.md §1). */
export const ClientToServer = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('message.send'),
    threadId: z.uuid(),
    clientMessageId: z.string().min(1),
    text: z.string().min(1).max(8000),
  }),
  z.object({ type: z.literal('message.cancel'), threadId: z.uuid() }),
]);
export type ClientToServer = z.infer<typeof ClientToServer>;

export const ServerToClient = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('message.delta'),
    threadId: z.uuid(),
    messageId: z.uuid(),
    text: z.string(),
  }),
  z.object({ type: z.literal('message.done'), threadId: z.uuid(), messageId: z.uuid() }),
  z.object({
    type: z.literal('approval.requested'),
    approvalId: z.uuid(),
    summary: z.string(),
    expiresAt: z.iso.datetime(),
  }),
  z.object({ type: z.literal('error'), code: z.string(), message: z.string() }),
]);
export type ServerToClient = z.infer<typeof ServerToClient>;
