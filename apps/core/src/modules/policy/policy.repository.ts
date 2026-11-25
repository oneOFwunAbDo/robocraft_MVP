import type { PolicyMode, RiskTier } from '@friday/contracts';
import { Injectable } from '@nestjs/common';
import type { PrismaService } from '../../platform/prisma.service.js';
import type { TenantContext } from '../../platform/tenant-context.js';
import type { ActiveRule } from './policy.domain.js';

export interface RuleRecord extends ActiveRule {
  readonly id: string;
  readonly state: 'Proposed' | 'Active' | 'Retired';
  readonly source: string;
}

@Injectable()
export class PolicyRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
  ) {}

  async active(tier: RiskTier): Promise<ActiveRule | null> {
    const r = await this.prisma.db.policyRule.findFirst({
      where: { tenantId: this.tenant.tenantId, riskTier: tier, state: 'Active' },
      orderBy: { confirmedAt: 'desc' },
    });
    return r ? toRule(r) : null;
  }

  async list(states: RuleRecord['state'][] = ['Proposed', 'Active']): Promise<RuleRecord[]> {
    const rows = await this.prisma.db.policyRule.findMany({
      where: { tenantId: this.tenant.tenantId, state: { in: states } },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toRule);
  }

  async find(id: string): Promise<RuleRecord | null> {
    const r = await this.prisma.db.policyRule.findFirst({
      where: { id, tenantId: this.tenant.tenantId },
    });
    return r ? toRule(r) : null;
  }

  /** Replaces any earlier proposal for the same tier. */
  async propose(rule: ActiveRule, source: string): Promise<RuleRecord> {
    const tenantId = this.tenant.tenantId;
    await this.prisma.db.policyRule.updateMany({
      where: { tenantId, riskTier: rule.riskTier, state: 'Proposed' },
      data: { state: 'Retired' },
    });
    const r = await this.prisma.db.policyRule.create({
      data: {
        tenantId,
        riskTier: rule.riskTier,
        mode: rule.mode,
        spendLimit: rule.spendLimit,
        currency: rule.currency,
        state: 'Proposed',
        source,
      },
    });
    return toRule(r);
  }

  /** Makes a rule Active and retires the tier's previous active rule. */
  async activate(id: string, confirmedBy: string): Promise<void> {
    const tenantId = this.tenant.tenantId;
    const rule = await this.prisma.db.policyRule.findFirstOrThrow({ where: { id, tenantId } });
    await this.prisma.db.policyRule.updateMany({
      where: { tenantId, riskTier: rule.riskTier, state: 'Active' },
      data: { state: 'Retired' },
    });
    await this.prisma.db.policyRule.update({
      where: { id },
      data: { state: 'Active', confirmedAt: new Date(), confirmedBy },
    });
  }

  async retire(id: string): Promise<void> {
    await this.prisma.db.policyRule.updateMany({
      where: { id, tenantId: this.tenant.tenantId },
      data: { state: 'Retired' },
    });
  }
}

function toRule(r: {
  id: string;
  riskTier: string;
  mode: string;
  spendLimit: { toNumber(): number } | null;
  currency: string | null;
  state: string;
  source: string;
}): RuleRecord {
  return {
    id: r.id,
    riskTier: r.riskTier as RiskTier,
    mode: r.mode as PolicyMode,
    spendLimit: r.spendLimit === null ? null : r.spendLimit.toNumber(),
    currency: r.currency,
    state: r.state as RuleRecord['state'],
    source: r.source,
  };
}
