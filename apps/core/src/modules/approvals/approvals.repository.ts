import type { ApprovalDto, ApprovalState, RiskTier } from '@friday/contracts';
import { Injectable } from '@nestjs/common';
import type { PrismaService } from '../../platform/prisma.service.js';
import type { TenantContext } from '../../platform/tenant-context.js';
import { needsScreenConfirmation, sourcesOf } from './approval.domain.js';

export interface ApprovalRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly taskId: string;
  readonly toolCallId: string;
  readonly toolId: string;
  readonly state: ApprovalState;
  readonly riskTier: RiskTier;
  readonly summary: string;
  readonly amount: number | null;
  readonly currency: string | null;
  readonly urgency: 'normal' | 'high';
  readonly escalationStep: number;
  readonly expiresAt: Date;
  readonly createdAt: Date;
}

type Row = {
  id: string;
  tenantId: string;
  taskId: string;
  toolCallId: string;
  state: string;
  riskTier: string;
  summary: string;
  amount: { toNumber(): number } | null;
  currency: string | null;
  urgency: string;
  escalationStep: number;
  expiresAt: Date;
  createdAt: Date;
  toolCall: { toolId: string };
};

const include = { toolCall: { select: { toolId: true } } } as const;

const toRecord = (r: Row): ApprovalRecord => ({
  id: r.id,
  tenantId: r.tenantId,
  taskId: r.taskId,
  toolCallId: r.toolCallId,
  toolId: r.toolCall.toolId,
  state: r.state as ApprovalState,
  riskTier: r.riskTier as RiskTier,
  summary: r.summary,
  amount: r.amount === null ? null : r.amount.toNumber(),
  currency: r.currency,
  urgency: r.urgency as 'normal' | 'high',
  escalationStep: r.escalationStep,
  expiresAt: r.expiresAt,
  createdAt: r.createdAt,
});

export const toApprovalDto = (a: ApprovalRecord): ApprovalDto => ({
  id: a.id,
  state: a.state,
  riskTier: a.riskTier,
  toolId: a.toolId,
  summary: a.summary,
  amount: a.amount,
  currency: a.currency,
  needsConfirmation: needsScreenConfirmation(a.riskTier),
  createdAt: a.createdAt.toISOString(),
  expiresAt: a.expiresAt.toISOString(),
});

@Injectable()
export class ApprovalsRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
  ) {}

  async create(data: {
    toolCallId: string;
    taskId: string;
    riskTier: RiskTier;
    summary: string;
    amount: number | null;
    currency: string | null;
    urgency: 'normal' | 'high';
    expiresAt: Date;
  }): Promise<ApprovalRecord> {
    const r = await this.prisma.db.approval.create({
      data: { ...data, tenantId: this.tenant.tenantId, state: 'Pending' },
      include,
    });
    return toRecord(r);
  }

  async find(id: string): Promise<ApprovalRecord | null> {
    const r = await this.prisma.db.approval.findFirst({
      where: { id, tenantId: this.tenant.tenantId },
      include,
    });
    return r ? toRecord(r) : null;
  }

  async list(states: readonly ApprovalState[], limit = 100): Promise<ApprovalRecord[]> {
    const rows = await this.prisma.db.approval.findMany({
      where: { tenantId: this.tenant.tenantId, state: { in: [...states] } },
      orderBy: { createdAt: 'desc' },
      take: limit,
      include,
    });
    return rows.map(toRecord);
  }

  /**
   * Moves to `to` only from a state that allows it. Returns false if another decision got there
   * first, so two people tapping Approve and Reject at once can't both win.
   */
  async transition(
    id: string,
    to: ApprovalState,
    extra: { decidedBy?: string; channel?: string; escalationStep?: number } = {},
  ): Promise<boolean> {
    const terminal = to === 'Approved' || to === 'Rejected' || to === 'Expired';
    const { count } = await this.prisma.db.approval.updateMany({
      where: { id, tenantId: this.tenant.tenantId, state: { in: sourcesOf(to) } },
      data: {
        state: to,
        ...(extra.decidedBy ? { decidedBy: extra.decidedBy } : {}),
        ...(extra.channel ? { channel: extra.channel } : {}),
        ...(extra.escalationStep !== undefined ? { escalationStep: extra.escalationStep } : {}),
        ...(terminal ? { decidedAt: new Date() } : {}),
      },
    });
    return count === 1;
  }

  async setStep(id: string, escalationStep: number): Promise<void> {
    await this.prisma.db.approval.updateMany({
      where: { id, tenantId: this.tenant.tenantId },
      data: { escalationStep },
    });
  }
}
