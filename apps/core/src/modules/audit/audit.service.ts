import { Injectable } from '@nestjs/common';
import type { PrismaService } from '../../platform/prisma.service.js';
import type { TenantContext } from '../../platform/tenant-context.js';

/** Append-only log of everything Friday and members do (Principle 6). */
@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
  ) {}

  /** `actor`: "friday", "system", or "member:<id>" (defaults to the member in context). */
  async record(action: string, data: Record<string, unknown>, actor?: string): Promise<void> {
    const memberId = this.tenant.memberId;
    await this.prisma.db.auditEvent.create({
      data: {
        tenantId: this.tenant.tenantId,
        actor: actor ?? (memberId ? `member:${memberId}` : 'system'),
        action,
        data: JSON.parse(JSON.stringify(data)),
      },
    });
  }

  async recent(limit = 50) {
    const rows = await this.prisma.db.auditEvent.findMany({
      where: { tenantId: this.tenant.tenantId },
      orderBy: { id: 'desc' },
      take: limit,
    });
    return rows.map((r) => ({
      id: String(r.id),
      actor: r.actor,
      action: r.action,
      data: r.data,
      at: r.at.toISOString(),
    }));
  }
}
