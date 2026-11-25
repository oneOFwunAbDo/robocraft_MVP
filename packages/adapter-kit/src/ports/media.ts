import { definePort } from '../port.js';

export interface MediaSessionRequest {
  readonly room: string;
  /** Participant identity of the member joining. */
  readonly identity: string;
  readonly name: string;
  /** Passed to the voice agent that joins the room. */
  readonly metadata: Readonly<Record<string, string>>;
}

export interface MediaSession {
  readonly url: string;
  readonly token: string;
  readonly room: string;
}

/**
 * Real-time media for calls (RealtimeMediaPort in adapters.md §3): creates a room,
 * dispatches the voice agent into it, and returns what the member's app needs to join.
 * With no binding, calls fall back to the browser's own speech and the brain protocol.
 */
export interface MediaPort {
  createSession(request: MediaSessionRequest): Promise<MediaSession>;
  endSession(room: string): Promise<void>;
}
export const MediaPort = definePort<MediaPort>('media');
