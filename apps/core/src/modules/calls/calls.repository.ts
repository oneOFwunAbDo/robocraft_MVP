import { Injectable } from '@nestjs/common';
import type { PrismaService } from '../../platform/prisma.service.js';
import type { TenantContext } from '../../platform/tenant-context.js';

export type CallState = 'Created' | 'Ringing' | 'Connected' | 'Missed' | 'Declined' | 'Ended';

export interface CallRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly memberId: string;
  readonly threadId: string;
  readonly direction: 'inbound' | 'outbound';
  readonly room: string;
  readonly state: CallState;
  readonly reason: string | null;
  readonly approvalId: string | null;
}

/** CallSession state machine (domain.md §5). */
const FROM: Record<CallState, CallState[]> = {
  Created: [],
  Ringing: ['Created'],
  Connected: ['Created', 'Ringing'],
  Missed: ['Ringing'],
  Declined: ['Ringing'],
  Ended: ['Connected', 'Created'],
};

@Injectable()
export class CallsRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
  ) {}

  async create(data: {
    id: string;
    memberId: string;
    threadId: string;
    direction: 'inbound' | 'outbound';
    state: CallState;
    reason: string | null;
    approvalId: string | null;
  }): Promise<CallRecord> {
    const r = await this.prisma.db.callSession.create({
      data: { ...data, tenantId: this.tenant.tenantId, room: `friday-call-${data.id}` },
    });
    return r as CallRecord;
  }

  async find(id: string): Promise<CallRecord | null> {
    return (await this.prisma.db.callSession.findFirst({
      where: { id, tenantId: this.tenant.tenantId },
    })) as CallRecord | null;
  }

  /** Cross-tenant lookup for the brain endpoint, which learns the tenant from the call. */
  async findAnyTenant(id: string): Promise<CallRecord | null> {
    return (await this.prisma.client.callSession.findUnique({
      where: { id },
    })) as CallRecord | null;
  }

  async transition(id: string, to: CallState): Promise<boolean> {
    const { count } = await this.prisma.db.callSession.updateMany({
      where: { id, tenantId: this.tenant.tenantId, state: { in: FROM[to] } },
      data: {
        state: to,
        ...(to === 'Connected' ? { answeredAt: new Date() } : {}),
        ...(['Missed', 'Declined', 'Ended'].includes(to) ? { endedAt: new Date() } : {}),
      },
    });
    return count === 1;
  }
}
