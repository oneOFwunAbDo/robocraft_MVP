import { QUESTIONS } from '@friday/contracts';
import { describe, expect, it } from 'vitest';
import { inQuietHours, nudgeDelayDays, progress, SKIP_LATER_MS } from './onboarding.domain.js';

const now = new Date('2026-11-25T10:00:00Z');
const slotsOf = (chapter: string) =>
  QUESTIONS.filter((q) => q.chapter === chapter).map((q) => q.slot);

describe('onboarding progress', () => {
  it('starts with chapter 1, high-importance questions first', () => {
    const p = progress({ answeredSlots: new Set(), skips: new Map(), state: 'NotStarted', now });
    expect(p.next[0]?.chapter).toBe('boss');
    expect(p.trustPercent).toBe(0);
    expect(p.state).toBe('NotStarted');
  });

  it('moves to Essentials when chapter 1 is done', () => {
    const p = progress({
      answeredSlots: new Set(slotsOf('boss')),
      skips: new Map(),
      state: 'InProgress',
      now,
    });
    expect(p.state).toBe('Essentials');
    expect(p.chapters.find((c) => c.id === 'boss')?.done).toBe(true);
    expect(p.next[0]?.chapter).toBe('tour');
  });

  it('snoozes "later" skips for three days, and drops "never" skips for good', () => {
    const [q1, q2] = QUESTIONS;
    const skips = new Map([
      [q1?.id ?? '', { mode: 'later' as const, at: now }],
      [q2?.id ?? '', { mode: 'never' as const, at: now }],
    ]);
    const soon = progress({ answeredSlots: new Set(), skips, state: 'InProgress', now });
    expect(soon.next.map((q) => q.id)).not.toContain(q1?.id);
    expect(soon.next.map((q) => q.id)).not.toContain(q2?.id);
    const later = progress({
      answeredSlots: new Set(),
      skips,
      state: 'InProgress',
      now: new Date(now.getTime() + SKIP_LATER_MS + 1),
    });
    expect(later.next.map((q) => q.id)).toContain(q1?.id);
    expect(later.next.map((q) => q.id)).not.toContain(q2?.id);
  });

  it('completes when every question is answered or skipped for good', () => {
    const p = progress({
      answeredSlots: new Set(QUESTIONS.map((q) => q.slot)),
      skips: new Map(),
      state: 'Essentials',
      now,
    });
    expect(p.state).toBe('Completed');
    expect(p.trustPercent).toBe(100);
    expect(p.next).toEqual([]);
  });
});

describe('nudges', () => {
  it('backs off 1, 2, 4, 8 days, capped at 14', () => {
    expect([0, 1, 2, 3, 4, 9].map(nudgeDelayDays)).toEqual([1, 2, 4, 8, 14, 14]);
  });

  it('respects quiet hours, including ranges across midnight', () => {
    expect(inQuietHours('22:00-07:00', 23, 30)).toBe(true);
    expect(inQuietHours('22:00-07:00', 6, 59)).toBe(true);
    expect(inQuietHours('22:00-07:00', 7, 0)).toBe(false);
    expect(inQuietHours('13-15', 14, 0)).toBe(true);
    expect(inQuietHours(null, 3, 0)).toBe(true);
    // Unparseable text falls back to nights only.
    expect(inQuietHours('during the match', 12, 0)).toBe(false);
    expect(inQuietHours('during the match', 23, 0)).toBe(true);
  });
});
