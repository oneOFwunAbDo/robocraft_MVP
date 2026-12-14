import { type Money } from '@friday/adapter-kit';
import { DEFAULT_POLICY_MODES, PolicyMode, RiskTier } from '@friday/contracts';

export interface ActiveRule {
  readonly riskTier: RiskTier;
  readonly mode: PolicyMode;
  readonly spendLimit: number | null;
  readonly currency: string | null;
}

export type PolicyOutcome = 'allow' | 'allow_notify' | 'ask';

export interface PolicyDecision {
  readonly outcome: PolicyOutcome;
  readonly mode: PolicyMode;
  readonly reason: string;
}

/**
 * The policy gate (domain.md §4). Pure, so it's tested exhaustively without a database.
 * Unknown amounts and currency mismatches always ask: when in doubt, ask.
 */
export function decide(
  tier: RiskTier,
  rule: ActiveRule | null,
  spend: Money | null,
): PolicyDecision {
  const mode = rule?.mode ?? DEFAULT_POLICY_MODES[tier];
  switch (mode) {
    case 'AUTO':
      return { outcome: 'allow', mode, reason: 'allowed without asking' };
    case 'AUTO_NOTIFY':
      return { outcome: 'allow_notify', mode, reason: 'allowed, owner is told afterwards' };
    case 'ALWAYS_ASK':
      return { outcome: 'ask', mode, reason: 'this kind of action always needs approval' };
    case 'ASK_ABOVE_LIMIT': {
      const limit = rule?.spendLimit ?? null;
      if (limit === null) return { outcome: 'ask', mode, reason: 'no spending limit is set' };
      if (!spend) return { outcome: 'ask', mode, reason: 'the amount is unknown' };
      if (rule?.currency && spend.currency !== rule.currency) {
        return {
          outcome: 'ask',
          mode,
          reason: `the amount is in ${spend.currency}, the limit in ${rule.currency}`,
        };
      }
      return spend.amount <= limit
        ? {
            outcome: 'allow_notify',
            mode,
            reason: `${spend.amount} is within the limit of ${limit}`,
          }
        : { outcome: 'ask', mode, reason: `${spend.amount} is above the limit of ${limit}` };
    }
  }
}

const MAY: Record<RiskTier, string> = {
  T0_READ: 'look things up',
  T1_REVERSIBLE: 'do small, reversible things (drafts, calendar holds)',
  T1_MESSAGE: 'send messages and emails for you',
  T2_FINANCIAL: 'spend money',
  T3_LEGAL_IRREVERSIBLE: 'sign, cancel, or send money abroad',
};
const BEFORE: Record<RiskTier, string> = {
  T0_READ: 'looks things up',
  T1_REVERSIBLE: 'does small, reversible things (drafts, calendar holds)',
  T1_MESSAGE: 'sends messages or emails for you',
  T2_FINANCIAL: 'spends money',
  T3_LEGAL_IRREVERSIBLE: 'signs, cancels, or sends money abroad',
};

/** Plain, joke-free sentence for the summary screen (onboarding.md §5). */
export function ruleSentence(rule: ActiveRule): string {
  switch (rule.mode) {
    case 'AUTO':
      return `Friday may ${MAY[rule.riskTier]} without asking.`;
    case 'AUTO_NOTIFY':
      return `Friday may ${MAY[rule.riskTier]} and tells you afterwards.`;
    case 'ALWAYS_ASK':
      return `Friday asks you before it ${BEFORE[rule.riskTier]}.`;
    case 'ASK_ABOVE_LIMIT':
      return rule.spendLimit === null
        ? 'Friday asks you before it spends money.'
        : `Friday may spend up to ${rule.spendLimit}${rule.currency ? ` ${rule.currency}` : ''} per order without asking.`;
  }
}
