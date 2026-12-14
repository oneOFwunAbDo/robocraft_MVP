import {
  defineAdapter,
  definePlugin,
  type MediaPort,
  MediaPort as MediaPortToken,
  type MediaSession,
  type MediaSessionRequest,
} from '@friday/adapter-kit';
import { AccessToken, AgentDispatchClient, RoomServiceClient } from 'livekit-server-sdk';
import { z } from 'zod';

export interface LiveKitOptions {
  /** wss://<project>.livekit.cloud */
  readonly url: string;
  readonly apiKey: string;
  readonly apiSecret: string;
  /** The voice-worker's registered agent name. */
  readonly agentName: string;
}

/** The REST host for a LiveKit websocket URL. */
export const httpUrlOf = (url: string) => url.replace(/^ws(s?):\/\//, 'http$1://');

/**
 * Calls over LiveKit: a room per call, the Friday voice agent dispatched into it with the call's
 * metadata, and a short-lived token for the member's app.
 */
type Dispatcher = Pick<AgentDispatchClient, 'createDispatch'>;
type Rooms = Pick<RoomServiceClient, 'deleteRoom'>;

export class LiveKitMedia implements MediaPort {
  readonly #dispatch: Dispatcher;
  readonly #rooms: Rooms;

  constructor(
    private readonly options: LiveKitOptions,
    clients?: { dispatch: Dispatcher; rooms: Rooms },
  ) {
    const host = httpUrlOf(options.url);
    this.#dispatch =
      clients?.dispatch ?? new AgentDispatchClient(host, options.apiKey, options.apiSecret);
    this.#rooms = clients?.rooms ?? new RoomServiceClient(host, options.apiKey, options.apiSecret);
  }

  async createSession(request: MediaSessionRequest): Promise<MediaSession> {
    await this.#dispatch.createDispatch(request.room, this.options.agentName, {
      metadata: JSON.stringify(request.metadata),
    });
    const token = new AccessToken(this.options.apiKey, this.options.apiSecret, {
      identity: request.identity,
      name: request.name,
      ttl: '1h',
    });
    token.addGrant({
      room: request.room,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });
    return { url: this.options.url, token: await token.toJwt(), room: request.room };
  }

  async endSession(room: string): Promise<void> {
    await this.#rooms.deleteRoom(room);
  }
}

export default definePlugin({
  id: 'media-livekit',
  version: '0.1.0',
  factories: [
    defineAdapter({
      port: MediaPortToken,
      id: 'livekit',
      configSchema: z.object({
        url: z.string().regex(/^wss?:\/\//, 'A wss:// LiveKit URL'),
        apiKey: z.string().min(1),
        apiSecret: z.string().min(1),
        agentName: z.string().default('friday'),
      }),
      create: (cfg) => new LiveKitMedia(cfg),
    }),
  ],
});
