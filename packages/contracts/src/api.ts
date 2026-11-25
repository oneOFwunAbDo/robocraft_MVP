import { z } from 'zod';
import { RiskTier } from './policy.js';

/** REST shapes shared by core, web and mobile. */

export const MemberRole = z.enum(['owner', 'manager', 'staff']);
export type MemberRole = z.infer<typeof MemberRole>;

export const MeDto = z.object({
  tenant: z.object({ id: z.uuid(), name: z.string(), currency: z.string(), timezone: z.string() }),
  member: z.object({ id: z.uuid(), role: MemberRole, displayName: z.string(), locale: z.string() }),
  defaultThreadId: z.uuid(),
});
export type MeDto = z.infer<typeof MeDto>;

export const MessageDto = z.object({
  id: z.uuid(),
  threadId: z.uuid(),
  role: z.enum(['user', 'assistant', 'notice']),
  text: z.string(),
  createdAt: z.iso.datetime(),
});
export type MessageDto = z.infer<typeof MessageDto>;

export const ApprovalState = z.enum([
  'Pending',
  'Notified',
  'Ringing',
  'Confirming',
  'Approved',
  'Rejected',
  'Expired',
]);
export type ApprovalState = z.infer<typeof ApprovalState>;

export const ApprovalDto = z.object({
  id: z.uuid(),
  state: ApprovalState,
  riskTier: RiskTier,
  toolId: z.string(),
  summary: z.string(),
  amount: z.number().nullable(),
  currency: z.string().nullable(),
  /** True when approving needs on-screen confirmation (T2/T3, ADR-0009). */
  needsConfirmation: z.boolean(),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
});
export type ApprovalDto = z.infer<typeof ApprovalDto>;

export const DecisionBody = z.object({
  decision: z.enum(['approve', 'reject']),
  channel: z.enum(['app', 'web']).default('web'),
});
export type DecisionBody = z.infer<typeof DecisionBody>;

export const CallMode = z.enum(['livekit', 'browser']);
export type CallMode = z.infer<typeof CallMode>;

export const CallJoinDto = z.object({
  callSessionId: z.uuid(),
  mode: CallMode,
  /** Present in livekit mode. */
  livekit: z.object({ url: z.string(), token: z.string(), room: z.string() }).optional(),
});
export type CallJoinDto = z.infer<typeof CallJoinDto>;

export const RegisterDeviceBody = z.object({
  platform: z.enum(['android', 'web']),
  pushToken: z.string().min(1).max(4096),
  appVersion: z.string().max(40).optional(),
});
export type RegisterDeviceBody = z.infer<typeof RegisterDeviceBody>;

export const OnboardingAnswerBody = z.object({
  questionId: z.string(),
  value: z.unknown(),
  channel: z.enum(['card', 'chat', 'voice']).default('card'),
});
export type OnboardingAnswerBody = z.infer<typeof OnboardingAnswerBody>;

export const OnboardingSkipBody = z.object({
  questionId: z.string(),
  /** "later" brings it back through nudges; "never" stops asking. */
  mode: z.enum(['later', 'never']).default('later'),
});
export type OnboardingSkipBody = z.infer<typeof OnboardingSkipBody>;
