import {
  CHAPTERS,
  type ChapterId,
  type HumorLevel,
  type OnboardingState,
  QUESTIONS,
  type Question,
} from '@friday/contracts';

export interface Skip {
  readonly mode: 'later' | 'never';
  readonly at: Date;
}

export interface ProgressInput {
  readonly answeredSlots: ReadonlySet<string>;
  readonly skips: ReadonlyMap<string, Skip>;
  readonly state: OnboardingState;
  readonly now: Date;
}

export interface ChapterProgress {
  readonly id: ChapterId;
  readonly answered: number;
  readonly total: number;
  readonly done: boolean;
}

export interface Progress {
  readonly state: OnboardingState;
  readonly chapters: ChapterProgress[];
  readonly trustPercent: number;
  readonly next: Question[];
}

/** "Ask me later" questions come back after this long. */
export const SKIP_LATER_MS = 3 * 24 * 3600_000;

const chapterOrder = new Map(CHAPTERS.map((c) => [c.id, c.order]));

/**
 * Progress through the First Day interview (onboarding.md §1, §7). Pure.
 * A question counts as handled when its slot is filled or it was skipped for good;
 * "later" skips come back after three days.
 */
export function progress(input: ProgressInput): Progress {
  const handled = (q: Question) =>
    input.answeredSlots.has(q.slot) || input.skips.get(q.id)?.mode === 'never';
  const snoozed = (q: Question) => {
    const s = input.skips.get(q.id);
    return s?.mode === 'later' && input.now.getTime() - s.at.getTime() < SKIP_LATER_MS;
  };

  const chapters = CHAPTERS.map((c) => {
    const qs = QUESTIONS.filter((q) => q.chapter === c.id);
    const answered = qs.filter(handled).length;
    return { id: c.id, answered, total: qs.length, done: answered === qs.length };
  });
  const totalQ = QUESTIONS.length;
  const answeredQ = QUESTIONS.filter((q) => input.answeredSlots.has(q.slot)).length;

  const next = QUESTIONS.filter((q) => !handled(q) && !snoozed(q))
    .filter((q) => (q.dependsOn ?? []).every((d) => input.answeredSlots.has(d)))
    .sort(
      (a, b) =>
        (chapterOrder.get(a.chapter) ?? 0) - (chapterOrder.get(b.chapter) ?? 0) ||
        (a.importance === b.importance ? 0 : a.importance === 'high' ? -1 : 1),
    );

  const essentials = chapters.find((c) => c.id === 'boss')?.done ?? false;
  const all = chapters.every((c) => c.done);
  let state = input.state;
  if (all) state = 'Completed';
  else if (state === 'InProgress' && essentials) state = 'Essentials';
  else if (state === 'Completed') state = 'Paused'; // new questions were added (§7)

  return { state, chapters, trustPercent: Math.round((answeredQ / totalQ) * 100), next };
}

/** The state after the member starts or continues playing. */
export function resumed(state: OnboardingState): OnboardingState {
  return state === 'NotStarted' || state === 'Paused' || state === 'Deferred'
    ? 'InProgress'
    : state;
}

/** Backoff for ignored nudges: 1, 2, 4, 8 days, capped at 14 (onboarding.md §4). */
export function nudgeDelayDays(ignoredNudges: number): number {
  return Math.min(14, 2 ** Math.max(0, ignoredNudges));
}

/** Parses "22:00-07:00" style quiet hours. Returns true if `hour:minute` falls inside. */
export function inQuietHours(quiet: string | null, hour: number, minute: number): boolean {
  const m = quiet?.match(/(\d{1,2})(?::(\d{2}))?\s*[-–to]+\s*(\d{1,2})(?::(\d{2}))?/);
  if (!m) return hour >= 22 || hour < 8; // safe default: nights
  const start = Number(m[1]) * 60 + Number(m[2] ?? 0);
  const end = Number(m[3]) * 60 + Number(m[4] ?? 0);
  const t = hour * 60 + minute;
  return start <= end ? t >= start && t < end : t >= start || t < end;
}

export const humorOf = (v: unknown): HumorLevel | null =>
  v === 'off' || v === 'light' || v === 'full' ? v : null;
