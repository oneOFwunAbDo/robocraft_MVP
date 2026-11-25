import type { Money } from '@friday/adapter-kit';
import { DEFAULT_POLICY_MODES, type RiskTier, RiskTier as RiskTiers } from '@friday/contracts';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../../platform/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import { type ActiveRule, decide, type PolicyDecision, ruleSentence } from './policy.domain.js';
import type { PolicyRepository } from './policy.repository.js';

@Injectable()
export class PolicyService {
  constructor(
    private readonly repo: PolicyRepository,
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
  ) {}

  async decide(tier: RiskTier, spend: Money | null): Promise<PolicyDecision> {
    return decide(tier, await this.repo.active(tier), spend);
  }

  propose(rule: ActiveRule, source: string) {
    return this.repo.propose(rule, source);
  }

  async rules() {
    const rows = await this.repo.list();
    return rows.map((r) => ({ ...r, sentence: ruleSentence(r) }));
  }

  /** What Friday may do, in plain words, for the system prompt. */
  async summary(): Promise<string[]> {
    const lines: string[] = [];
    for (const tier of RiskTiers.options) {
      const rule = (await this.repo.active(tier)) ?? {
        riskTier: tier,
        mode: DEFAULT_POLICY_MODES[tier],
        spendLimit: null,
        currency: null,
      };
      lines.push(ruleSentence(rule));
    }
    return lines;
  }

  async confirm(id: string, memberId: string): Promise<void> {
    await this.prisma.transaction(async () => {
      const rule = await this.repo.find(id);
      if (rule?.state !== 'Proposed') throw new NotFoundException('No proposed rule with that id');
      await this.repo.activate(id, memberId);
      await this.audit.record('policy.rule.confirmed', {
        ruleId: id,
        sentence: ruleSentence(rule),
      });
    });
  }

  async reject(id: string): Promise<void> {
    await this.prisma.transaction(async () => {
      const rule = await this.repo.find(id);
      if (rule?.state !== 'Proposed') throw new NotFoundException('No proposed rule with that id');
      await this.repo.retire(id);
      await this.audit.record('policy.rule.rejected', { ruleId: id });
    });
  }
}
