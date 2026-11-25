import { PushPort } from '@friday/adapter-kit';
import { Injectable, Logger } from '@nestjs/common';
import type { Ports } from '../../platform/adapters.js';
import type { PrismaService } from '../../platform/prisma.service.js';
import type { TenantContext } from '../../platform/tenant-context.js';
import type { TenancyService } from '../tenancy/tenancy.service.js';

export interface PushContent {
  readonly title: string;
  readonly body: string;
  readonly data?: Record<string, string>;
  readonly priority?: 'high' | 'normal';
  readonly approvalId?: string;
}

/** Sends a push notification to a member's Android devices, and records it. */
@Injectable()
export class MemberNotifier {
  readonly #log = new Logger('MemberNotifier');

  constructor(
    private readonly ports: Ports,
    private readonly tenancy: TenancyService,
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
  ) {}

  /** Returns how many devices got it. 0 when push isn't configured or the member has no device. */
  async push(memberId: string, content: PushContent): Promise<number> {
    const tenantId = this.tenant.tenantId;
    const push = await this.ports.optional(PushPort, tenantId);
    const tokens = await this.tenancy.deviceTokens(tenantId, memberId, 'android');
    let sent = 0;
    let detail = push ? (tokens.length ? '' : 'no device') : 'push not configured';
    if (push) {
      for (const token of tokens) {
        try {
          const result = await push.send(token, {
            kind: 'notification',
            priority: content.priority ?? 'normal',
            notification: { title: content.title, body: content.body },
            data: { ...(content.data ?? {}) },
          });
          if (result.status === 'sent') sent++;
          else if (result.status === 'invalid-token') await this.tenancy.forgetDevice(token);
          else detail = result.reason;
        } catch (error) {
          detail = String(error);
          this.#log.warn(`push to member ${memberId} failed: ${detail}`);
        }
      }
    }
    await this.prisma.db.notification.create({
      data: {
        tenantId,
        memberId,
        approvalId: content.approvalId ?? null,
        channel: 'push',
        status: sent > 0 ? 'sent' : 'skipped',
        detail: detail || null,
      },
    });
    return sent;
  }
}
