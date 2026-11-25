import { describe, expect, it } from 'vitest';
import { needsScreenConfirmation, sourcesOf, TERMINAL, TRANSITIONS } from './approval.domain.js';

describe('approval state machine', () => {
  it('terminal states have no way out', () => {
    for (const s of TERMINAL) expect(TRANSITIONS[s]).toEqual([]);
  });

  it('every open state can expire', () => {
    expect(sourcesOf('Expired').sort()).toEqual(['Confirming', 'Notified', 'Pending', 'Ringing']);
  });

  it('Confirming is reachable from any open state before it, never from a decision', () => {
    expect(sourcesOf('Confirming').sort()).toEqual(['Notified', 'Pending', 'Ringing']);
  });

  it('money and legal actions need on-screen confirmation, small ones do not', () => {
    expect(needsScreenConfirmation('T2_FINANCIAL')).toBe(true);
    expect(needsScreenConfirmation('T3_LEGAL_IRREVERSIBLE')).toBe(true);
    expect(needsScreenConfirmation('T1_REVERSIBLE')).toBe(false);
  });
});
