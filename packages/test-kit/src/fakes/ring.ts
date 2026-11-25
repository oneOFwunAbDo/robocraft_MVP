import type { RingPort, RingRequest, RingResult } from '@friday/adapter-kit';

export class FakeRing implements RingPort {
  readonly rings: RingRequest[] = [];
  readonly cancelled: string[] = [];
  /** Members whose phones can't be reached (no device registered, push failed…). */
  readonly unreachable = new Set<string>();

  async ring(request: RingRequest): Promise<RingResult> {
    if (this.unreachable.has(request.memberId))
      return { status: 'unreachable', reason: 'fake: unreachable' };
    this.rings.push(request);
    return { status: 'ringing' };
  }

  async cancel(callSessionId: string): Promise<void> {
    if (!this.cancelled.includes(callSessionId)) this.cancelled.push(callSessionId);
  }
}
