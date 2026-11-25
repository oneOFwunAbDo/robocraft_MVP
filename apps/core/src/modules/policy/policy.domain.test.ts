import { describe, expect, it } from 'vitest';
import { decide, ruleSentence } from './policy.domain.js';

const limit = (spendLimit: number | null, currency = 'JOD') =>
  ({ riskTier: 'T2_FINANCIAL', mode: 'ASK_ABOVE_LIMIT', spendLimit, currency }) as const;

describe('policy gate', () => {
  it('uses safe defaults when there is no confirmed rule', () => {
    expect(decide('T0_READ', null, null).outcome).toBe('allow');
    expect(decide('T1_REVERSIBLE', null, null).outcome).toBe('allow_notify');
    expect(decide('T2_FINANCIAL', null, { amount: 1, currency: 'JOD' }).outcome).toBe('ask');
    expect(decide('T3_LEGAL_IRREVERSIBLE', null, null).outcome).toBe('ask');
  });

  it('ASK_ABOVE_LIMIT allows at or under the limit and asks above it', () => {
    expect(decide('T2_FINANCIAL', limit(300), { amount: 300, currency: 'JOD' }).outcome).toBe(
      'allow_notify',
    );
    expect(decide('T2_FINANCIAL', limit(300), { amount: 640, currency: 'JOD' })).toMatchObject({
      outcome: 'ask',
      reason: '640 is above the limit of 300',
    });
  });

  it('asks when the amount is unknown, the limit is missing, or currencies differ', () => {
    expect(decide('T2_FINANCIAL', limit(300), null).outcome).toBe('ask');
    expect(decide('T2_FINANCIAL', limit(null), { amount: 1, currency: 'JOD' }).outcome).toBe('ask');
    expect(decide('T2_FINANCIAL', limit(300), { amount: 1, currency: 'USD' }).outcome).toBe('ask');
  });

  it('writes plain sentences for the summary screen', () => {
    expect(ruleSentence(limit(300))).toBe(
      'Friday may spend up to 300 JOD per order without asking.',
    );
    expect(
      ruleSentence({
        riskTier: 'T1_REVERSIBLE',
        mode: 'AUTO_NOTIFY',
        spendLimit: null,
        currency: null,
      }),
    ).toBe(
      'Friday may do small, reversible things (drafts, calendar holds) and tells you afterwards.',
    );
  });
});
