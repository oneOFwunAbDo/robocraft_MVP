import { describe, expect, it } from 'vitest';
import { CHAPTERS, QUESTIONS } from './onboarding.js';

describe('onboarding question bank', () => {
  it('has unique question ids', () => {
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(QUESTIONS.length);
  });

  it('every question belongs to a known chapter and every chapter has questions', () => {
    const chapters = new Set(CHAPTERS.map((c) => c.id));
    for (const q of QUESTIONS) expect(chapters.has(q.chapter), q.id).toBe(true);
    for (const c of CHAPTERS)
      expect(
        QUESTIONS.some((q) => q.chapter === c.id),
        c.id,
      ).toBe(true);
  });

  it('has plain and fun copy in English and Arabic for every question', () => {
    for (const q of QUESTIONS) {
      for (const lang of ['en', 'ar'] as const) {
        expect(q.copy[lang].plain.length, `${q.id} ${lang} plain`).toBeGreaterThan(5);
        expect(q.copy[lang].fun.length, `${q.id} ${lang} fun`).toBeGreaterThan(5);
      }
    }
  });

  it('choice questions list options that their value schema accepts', () => {
    for (const q of QUESTIONS.filter((x) => x.options)) {
      for (const o of q.options ?? [])
        expect(q.value.safeParse(o.value).success, `${q.id}=${o.value}`).toBe(true);
    }
  });

  it('dependsOn points to real slots', () => {
    const slots = new Set(QUESTIONS.map((q) => q.slot));
    for (const q of QUESTIONS)
      for (const d of q.dependsOn ?? []) expect(slots.has(d), `${q.id} → ${d}`).toBe(true);
  });

  it('the spend-limit answer proposes an ASK_ABOVE_LIMIT rule, never an active one', () => {
    const q = QUESTIONS.find((x) => x.id === 'money.autoSpendLimit');
    expect(q?.proposes?.(300, { currency: 'JOD' })).toEqual({
      riskTier: 'T2_FINANCIAL',
      mode: 'ASK_ABOVE_LIMIT',
      spendLimit: 300,
      currency: 'JOD',
    });
  });
});
