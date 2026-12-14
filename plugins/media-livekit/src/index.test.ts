import { describe, expect, it, vi } from 'vitest';
import { httpUrlOf, LiveKitMedia } from './index.js';

const options = {
  url: 'wss://demo.livekit.cloud',
  apiKey: 'key',
  apiSecret: 'a-secret-that-is-long-enough-for-hs256-signing',
  agentName: 'friday',
};

describe('LiveKitMedia', () => {
  it('talks to the REST API on the same host', () => {
    expect(httpUrlOf('wss://demo.livekit.cloud')).toBe('https://demo.livekit.cloud');
    expect(httpUrlOf('ws://localhost:7880')).toBe('http://localhost:7880');
  });

  it('dispatches Friday into the room and returns a token for that room and person', async () => {
    const createDispatch = vi.fn(async () => ({}) as never);
    const media = new LiveKitMedia(options, {
      dispatch: { createDispatch },
      rooms: { deleteRoom: vi.fn() },
    });
    const session = await media.createSession({
      room: 'call-1',
      identity: 'member-1',
      name: 'Lina',
      metadata: { callSessionId: 'c1' },
    });
    expect(createDispatch).toHaveBeenCalledWith('call-1', 'friday', {
      metadata: '{"callSessionId":"c1"}',
    });
    const claims = JSON.parse(
      Buffer.from(session.token.split('.')[1] ?? '', 'base64url').toString(),
    ) as { sub: string; video: { room: string; roomJoin: boolean } };
    expect(claims.sub).toBe('member-1');
    expect(claims.video).toMatchObject({ room: 'call-1', roomJoin: true });
    expect(session).toMatchObject({ url: options.url, room: 'call-1' });
  });
});
