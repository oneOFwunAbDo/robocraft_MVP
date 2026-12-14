import { z } from 'zod';

/** Every agent tool declares one of these (docs/architecture/domain.md §4). */
export const RiskTier = z.enum([
  'T0_READ',
  'T1_REVERSIBLE',
  /** Speaking for the owner: WhatsApp messages, emails, voice notes. Can't be unsent. */
  'T1_MESSAGE',
  'T2_FINANCIAL',
  'T3_LEGAL_IRREVERSIBLE',
]);
export type RiskTier = z.infer<typeof RiskTier>;

/** What a tenant lets Friday do for a given tier. */
export const PolicyMode = z.enum(['AUTO', 'AUTO_NOTIFY', 'ASK_ABOVE_LIMIT', 'ALWAYS_ASK']);
export type PolicyMode = z.infer<typeof PolicyMode>;

/** Proposed rules come from onboarding and only apply once confirmed in the app (ADR-0008). */
export const PolicyRuleState = z.enum(['Proposed', 'Active', 'Retired']);
export type PolicyRuleState = z.infer<typeof PolicyRuleState>;

/** Safe defaults, used until the owner confirms their own rules. */
export const DEFAULT_POLICY_MODES: Readonly<Record<RiskTier, PolicyMode>> = Object.freeze({
  T0_READ: 'AUTO',
  T1_REVERSIBLE: 'AUTO_NOTIFY',
  T1_MESSAGE: 'ALWAYS_ASK',
  T2_FINANCIAL: 'ALWAYS_ASK',
  T3_LEGAL_IRREVERSIBLE: 'ALWAYS_ASK',
});

/** Tiers whose approvals need on-screen confirmation after a spoken "yes" (ADR-0009). */
export const SCREEN_CONFIRMED_TIERS: ReadonlySet<RiskTier> = new Set([
  'T2_FINANCIAL',
  'T3_LEGAL_IRREVERSIBLE',
]);
