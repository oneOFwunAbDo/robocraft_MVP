import type {
  ApprovalDto,
  CallJoinDto,
  MeDto,
  MessageDto,
  OnboardingProgressDto,
} from '@friday/contracts';
import { API_URL, getToken } from './session';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${getToken() ?? ''}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  if (!res.ok) {
    let message = text;
    try {
      message = (JSON.parse(text) as { message?: string }).message ?? text;
    } catch {}
    throw new ApiError(res.status, message || res.statusText);
  }
  return (text ? JSON.parse(text) : undefined) as T;
}

export interface PolicyRule {
  id: string;
  riskTier: string;
  mode: string;
  spendLimit: number | null;
  currency: string | null;
  state: 'Proposed' | 'Active' | 'Retired';
  source: string;
  sentence?: string;
}

export const api = {
  me: () => call<MeDto>('GET', '/me'),
  messages: (threadId: string) => call<MessageDto[]>('GET', `/threads/${threadId}/messages`),
  approvals: (state: 'open' | 'all' = 'open') =>
    call<ApprovalDto[]>('GET', `/approvals?state=${state}`),
  decide: (id: string, decision: 'approve' | 'reject') =>
    call<ApprovalDto>('POST', `/approvals/${id}/decision`, { decision, channel: 'web' }),
  confirm: (id: string, decision: 'approve' | 'reject' = 'approve') =>
    call<ApprovalDto>('POST', `/approvals/${id}/confirm`, { decision }),
  onboarding: () => call<OnboardingProgressDto>('GET', '/onboarding'),
  answer: (questionId: string, value: unknown) =>
    call<OnboardingProgressDto>('POST', '/onboarding/answers', {
      questionId,
      value,
      channel: 'card',
    }),
  skip: (questionId: string, mode: 'later' | 'never' = 'later') =>
    call<OnboardingProgressDto>('POST', '/onboarding/skip', { questionId, mode }),
  rules: () => call<PolicyRule[]>('GET', '/policy/rules'),
  confirmRule: (id: string) => call<void>('POST', `/policy/rules/${id}/confirm`),
  rejectRule: (id: string) => call<void>('POST', `/policy/rules/${id}/reject`),
  review: () => call<{ queued: boolean }>('POST', '/autonomy/review', {}),
  dailyReview: (enabled: boolean, hour: number) =>
    call<void>('POST', '/autonomy/daily-review', { enabled, hour }),
  startCall: () => call<CallJoinDto>('POST', '/calls'),
  answerCall: (id: string) => call<CallJoinDto>('POST', `/calls/${id}/answer`),
  declineCall: (id: string) => call<void>('POST', `/calls/${id}/decline`),
  endCall: (id: string) => call<void>('POST', `/calls/${id}/end`),
  audit: () =>
    call<{ action: string; at: string; actor: string; data: unknown }[]>('GET', '/audit'),
};
