import { defineTool, type Money } from '@friday/adapter-kit';
import {
  DEFAULT_POLICY_MODES,
  PolicyMode,
  RiskTier,
  RiskTier as RiskTiers,
} from '@friday/contracts';
import { Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import { ToolCatalog, type TaskInfo } from '../../platform/agent-extensions.js';
import { PrismaService } from '../../platform/prisma.service.js';
import { TenantContext } from '../../platform/tenant-context.js';
import { AuditService } from '../audit/audit.service.js';
import { MemberNotifier } from '../notifications/member-notifier.js';
import { TenancyService } from '../tenancy/tenancy.service.js';
import { type ActiveRule, decide, type PolicyDecision, ruleSentence } from './policy.domain.js';
import { PolicyRepository } from './policy.repository.js';

/** Tiers the owner can change by asking Friday. Reading is always allowed, so it has no rule. */
const CHANGEABLE = RiskTiers.exclude(['T0_READ']);

/**
 * Only the owner talking to Friday, in chat or on a call, may ask for a rule change. Never a
 * scheduled or deferred run, whose text can come from customers' messages.
 */
export function canChangeRules(task: TaskInfo): boolean {
  return task.memberId !== null && (task.origin === 'chat' || task.origin === 'voice');
}

@Injectable()
export class PolicyService implements OnModuleInit {
  constructor(
    private readonly repo: PolicyRepository,
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
    private readonly tools: ToolCatalog,
    private readonly tenancy: TenancyService,
    private readonly tenant: TenantContext,
    private readonly notifier: MemberNotifier,
  ) {}

  onModuleInit(): void {
    this.tools.register(
      defineTool({
        id: 'policy.propose',
        description:
          'Change what you may do without asking, when the person asks you to (for example "send WhatsApp messages without asking me" or "ask me before spending over 200"). ' +
          'T1_REVERSIBLE: changes that can be undone. T1_MESSAGE: messages and emails sent for them. ' +
          'T2_FINANCIAL: spending or moving money. T3_LEGAL_IRREVERSIBLE: anything binding or permanent. ' +
          'Modes: AUTO (just do it), AUTO_NOTIFY (do it, then tell them), ASK_ABOVE_LIMIT (ask only above spendLimit), ALWAYS_ASK. ' +
          'The change only applies after they confirm it in the app, so tell them it is one tap in Settings.',
        risk: 'T0_READ',
        latency: 'fast',
        input: z.object({
          changes: z
            .array(
              z.object({
                tier: CHANGEABLE,
                mode: PolicyMode,
                spendLimit: z.number().positive().optional(),
              }),
            )
            .min(1)
            .max(4),
        }),
        output: z.object({ proposed: z.array(z.string()), instruction: z.string() }),
        run: async ({ changes }, ctx) => {
          if (!ctx.memberId) throw new Error('Only the owner can change what Friday may do');
          const tenant = await this.tenancy.tenant(this.tenant.tenantId);
          const rules = changes.map((c): ActiveRule => {
            if (c.mode === 'ASK_ABOVE_LIMIT' && c.spendLimit === undefined)
              throw new Error(`Ask them for the amount before setting a limit on ${c.tier}`);
            const limited = c.mode === 'ASK_ABOVE_LIMIT';
            return {
              riskTier: c.tier,
              mode: c.mode,
              spendLimit: limited ? (c.spendLimit ?? null) : null,
              currency: limited ? (tenant?.currency ?? null) : null,
            };
          });
          const proposed = rules.map(ruleSentence);
          await this.prisma.transaction(async () => {
            for (const rule of rules) await this.repo.propose(rule, 'conversation');
            await this.audit.record('policy.rule.proposed', { source: 'conversation', proposed });
          });
          await this.notifier
            .push(ctx.memberId, {
              title: 'Confirm what Friday may do',
              body: proposed.join(' '),
              data: { type: 'policy.proposed' },
            })
            .catch(() => 0);
          return {
            proposed,
            instruction:
              'Nothing changes until they confirm it: tell them it is waiting for one tap in Settings, under What Friday may do alone.',
          };
        },
      }),
      canChangeRules,
    );
  }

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
