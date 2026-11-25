import { defineTool, QueuePort } from '@friday/adapter-kit';
import {
  CHAPTERS,
  copyFor,
  type OnboardingProgressDto,
  type OnboardingState,
  questionById,
} from '@friday/contracts';
import {
  BadRequestException,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleInit,
} from '@nestjs/common';
import { z } from 'zod';
import type { Ports } from '../../platform/adapters.js';
import type {
  ContextContributors,
  TaskInfo,
  ToolCatalog,
} from '../../platform/agent-extensions.js';
import type { Clock } from '../../platform/clock.js';
import type { PrismaService } from '../../platform/prisma.service.js';
import type { RealtimeHub } from '../../platform/realtime-hub.js';
import type { TenantContext } from '../../platform/tenant-context.js';
import type { AuditService } from '../audit/audit.service.js';
import type { MemberNotifier } from '../notifications/member-notifier.js';
import { ruleSentence } from '../policy/policy.domain.js';
import type { PolicyService } from '../policy/policy.service.js';
import type { TenancyService } from '../tenancy/tenancy.service.js';
import { humorOf, inQuietHours, nudgeDelayDays, progress, resumed } from './onboarding.domain.js';
import type { OnboardingRepository } from './onboarding.repository.js';

export const NUDGE_QUEUE = 'onboarding.nudge';
type Channel = 'card' | 'chat' | 'voice';

/**
 * "Friday's First Day" (docs/architecture/onboarding.md). Answers arrive as cards (app/web)
 * or through the agent's tools (chat/call); both land here.
 */
@Injectable()
export class OnboardingService implements OnModuleInit, OnApplicationBootstrap {
  readonly #log = new Logger('Onboarding');

  constructor(
    private readonly repo: OnboardingRepository,
    private readonly policy: PolicyService,
    private readonly tenancy: TenancyService,
    private readonly audit: AuditService,
    private readonly hub: RealtimeHub,
    private readonly notifier: MemberNotifier,
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
    private readonly ports: Ports,
    private readonly tools: ToolCatalog,
    private readonly contributors: ContextContributors,
  ) {}

  onModuleInit(): void {
    this.#registerTools();
    this.contributors.register(10, (task) => this.#businessProfile(task));
    this.contributors.register(50, (task) => this.#brief(task));
  }

  async onApplicationBootstrap(): Promise<void> {
    const queue = await this.ports.optional(QueuePort);
    await queue?.work<{ tenantId: string; memberId: string }>(NUDGE_QUEUE, (job) =>
      this.tenant.run({ tenantId: job.data.tenantId, memberId: job.data.memberId }, () =>
        this.nudge(job.data.memberId),
      ),
    );
  }

  // ── reads ────────────────────────────────────────────────────────────────

  async dto(memberId: string): Promise<OnboardingProgressDto> {
    const { record, p } = await this.#compute(memberId);
    const rules = (await this.policy.rules()).filter((r) => r.state === 'Proposed');
    return {
      state: p.state,
      humorLevel: record.humorLevel,
      trustPercent: p.trustPercent,
      chapters: p.chapters,
      next: p.next.map((q) => q.id),
      proposedRules: rules.map((r) => ({
        id: r.id,
        riskTier: r.riskTier,
        mode: r.mode,
        spendLimit: r.spendLimit,
        currency: r.currency,
        sentence: ruleSentence(r),
      })),
    };
  }

  // ── writes ───────────────────────────────────────────────────────────────

  async answer(
    memberId: string,
    questionId: string,
    value: unknown,
    channel: Channel,
  ): Promise<OnboardingProgressDto> {
    const q = questionById(questionId);
    if (!q) throw new BadRequestException(`Unknown question ${questionId}`);
    const parsed = q.value.safeParse(value);
    if (!parsed.success) throw new BadRequestException(z.prettifyError(parsed.error));
    const tenant = await this.tenancy.tenant(this.tenant.tenantId);

    await this.prisma.transaction(async () => {
      await this.repo.setSlot(memberId, q.slot, parsed.data, channel);
      await this.repo.log(memberId, q.id, channel, 'answered');
      const record = await this.repo.progress(memberId);
      const humor = q.slot === 'member.humor' ? humorOf(parsed.data) : record.humorLevel;
      await this.repo.saveProgress(memberId, {
        state: resumed(record.state),
        humorLevel: humor,
        trustXp: record.trustXp + (q.importance === 'high' ? 15 : 10),
        ignoredNudges: 0,
      });
      if (q.slot === 'member.name')
        await this.tenancy.updateMember(tenant.id, memberId, { displayName: String(parsed.data) });
      if (q.slot === 'member.language')
        await this.tenancy.updateMember(tenant.id, memberId, { locale: String(parsed.data) });
      const rule = q.proposes?.(parsed.data, { currency: tenant.currency });
      if (rule) {
        await this.policy.propose(
          {
            riskTier: rule.riskTier,
            mode: rule.mode,
            spendLimit: rule.spendLimit ?? null,
            currency: rule.currency ?? null,
          },
          'onboarding',
        );
      }
      await this.audit.record('onboarding.answered', { questionId, channel });
    });
    return this.#publish(memberId);
  }

  async skip(memberId: string, questionId: string, mode: 'later' | 'never', channel: Channel) {
    if (!questionById(questionId)) throw new BadRequestException(`Unknown question ${questionId}`);
    await this.repo.log(memberId, questionId, channel, mode === 'never' ? 'skipped' : 'deferred');
    const record = await this.repo.progress(memberId);
    await this.repo.saveProgress(memberId, { state: resumed(record.state) });
    return this.#publish(memberId);
  }

  /** "Not now": Friday stops the interview and comes back later through nudges (§4). */
  async pause(memberId: string, deferred = false) {
    const record = await this.repo.progress(memberId);
    if (record.state !== 'Completed') {
      await this.repo.saveProgress(memberId, {
        state: deferred ? 'Deferred' : 'Paused',
        pausedAt: this.clock.now(),
      });
      await this.#scheduleNudge(memberId, record.ignoredNudges);
    }
    return this.#publish(memberId);
  }

  async resume(memberId: string) {
    const record = await this.repo.progress(memberId);
    await this.repo.saveProgress(memberId, { state: resumed(record.state), pausedAt: null });
    return this.#publish(memberId);
  }

  /** Marks the interview as started, e.g. on the first call. */
  async start(memberId: string): Promise<OnboardingState> {
    const record = await this.repo.progress(memberId);
    if (record.state === 'NotStarted')
      await this.repo.saveProgress(memberId, { state: 'InProgress' });
    return resumed(record.state);
  }

  /** A nudge job fired: a push like "Got 30 seconds?", within the rules of §4. */
  async nudge(memberId: string): Promise<void> {
    const { record, p } = await this.#compute(memberId);
    if (p.state === 'Completed' || p.next.length === 0) return;
    const tenant = await this.tenancy.tenant(this.tenant.tenantId);
    const slots = await this.repo.slots(memberId);
    const quiet = slots.find((s) => s.key === 'member.quietHours')?.value;
    const local = new Intl.DateTimeFormat('en-GB', {
      hour: 'numeric',
      minute: 'numeric',
      hourCycle: 'h23',
      timeZone: tenant.timezone,
    }).formatToParts(this.clock.now());
    const hour = Number(local.find((x) => x.type === 'hour')?.value ?? 12);
    const minute = Number(local.find((x) => x.type === 'minute')?.value ?? 0);
    if (inQuietHours(typeof quiet === 'string' ? quiet : null, hour, minute)) {
      await this.#scheduleNudge(memberId, record.ignoredNudges, 3);
      return;
    }
    const member = await this.tenancy.member(tenant.id, memberId);
    const lang = member.locale === 'ar' ? 'ar' : 'en';
    await this.notifier.push(memberId, {
      title: lang === 'ar' ? 'جمعة' : 'Friday',
      body:
        lang === 'ar'
          ? 'عندك ٣٠ ثانية؟ عندي ٣ أسئلة سريعة.'
          : 'Got 30 seconds? I have 3 quick questions so I can do more for you.',
      data: { type: 'onboarding.nudge' },
    });
    this.hub.send(memberId, { type: 'onboarding.updated', progress: await this.dto(memberId) });
    await this.repo.saveProgress(memberId, { ignoredNudges: record.ignoredNudges + 1 });
    await this.#scheduleNudge(memberId, record.ignoredNudges + 1);
  }

  // ── agent integration ────────────────────────────────────────────────────

  #registerTools(): void {
    const forPeople = (t: TaskInfo) => t.memberId !== null && t.profile !== 'background';
    this.tools.register(
      defineTool({
        id: 'profile.record',
        description:
          'Save the answer to an onboarding question (the "First Day" interview). Use the exact question id from your brief. Values: text answers as strings, numbers as numbers, choices as one of the listed option values.',
        risk: 'T0_READ',
        latency: 'fast',
        input: z.object({
          questionId: z.string(),
          value: z.union([z.string(), z.number(), z.boolean()]),
        }),
        output: z.object({
          saved: z.boolean(),
          nextQuestions: z.array(z.string()),
          trustPercent: z.number(),
        }),
        run: async ({ questionId, value }, ctx) => {
          if (!ctx.memberId) throw new Error('No member');
          const q = questionById(questionId);
          // Models often send numbers as strings ("300"); accept them for numeric questions.
          const coerced =
            typeof value === 'string' &&
            q &&
            q.value.safeParse(Number(value)).success &&
            !q.value.safeParse(value).success
              ? Number(value)
              : value;
          const dto = await this.answer(ctx.memberId, questionId, coerced, 'chat');
          return {
            saved: true,
            nextQuestions: dto.next.slice(0, 3),
            trustPercent: dto.trustPercent,
          };
        },
      }),
      forPeople,
    );
    this.tools.register(
      defineTool({
        id: 'onboarding.skip',
        description:
          'The person does not want to answer an onboarding question. mode "later" asks again in a few days, "never" stops asking it.',
        risk: 'T0_READ',
        latency: 'fast',
        input: z.object({
          questionId: z.string(),
          mode: z.enum(['later', 'never']).default('later'),
        }),
        output: z.object({ skipped: z.boolean() }),
        run: async ({ questionId, mode }, ctx) => {
          if (!ctx.memberId) throw new Error('No member');
          await this.skip(ctx.memberId, questionId, mode, 'chat');
          return { skipped: true };
        },
      }),
      forPeople,
    );
    this.tools.register(
      defineTool({
        id: 'onboarding.pause',
        description:
          'The person wants to stop the onboarding interview for now. Friday will continue it another time.',
        risk: 'T0_READ',
        latency: 'fast',
        input: z.object({}),
        output: z.object({ paused: z.boolean() }),
        run: async (_input, ctx) => {
          if (!ctx.memberId) throw new Error('No member');
          await this.pause(ctx.memberId);
          return { paused: true };
        },
      }),
      forPeople,
    );
  }

  /** What Friday knows about the business (memory module, kept here for the MVP). */
  async #businessProfile(task: TaskInfo) {
    const slots = await this.repo.slots(task.memberId);
    const lines = slots
      .filter((s) => !s.key.startsWith('policy.'))
      .map(
        (s) =>
          `${labelOf(s.key)}: ${typeof s.value === 'string' ? s.value : JSON.stringify(s.value)}`,
      );
    return { title: 'What you know about the business and this person', lines };
  }

  /** The interview brief (onboarding.md §2): next questions, humor, and how hard to push. */
  async #brief(task: TaskInfo) {
    if (!task.memberId || task.profile === 'background') return null;
    const { record, p } = await this.#compute(task.memberId);
    if (p.state === 'Completed' || p.next.length === 0) return null;
    const member = await this.tenancy.member(task.tenantId, task.memberId);
    const lang = member.locale === 'ar' ? 'ar' : 'en';
    const questions = p.next.slice(0, 3).map((q) => {
      const options = q.options
        ? ` Options: ${q.options.map((o) => `${o.value} (${o.label[lang]})`).join(', ')}.`
        : '';
      return `[${q.id}] ${copyFor(q, lang, record.humorLevel)}${options}`;
    });
    const active = p.state === 'NotStarted' || p.state === 'InProgress' || p.state === 'Essentials';
    const lines = [
      `Interview state: ${p.state}. Trust meter: ${p.trustPercent}%. Humor level: ${record.humorLevel ?? 'not set yet (ask it first)'}.`,
      `Chapters: ${p.chapters.map((c) => `${CHAPTERS.find((x) => x.id === c.id)?.title.en} ${c.answered}/${c.total}`).join('; ')}.`,
      'Next questions (ask in this order, one at a time):',
      ...questions,
      'Save each answer with profile.record straight away. If they skip a question, use onboarding.skip. If they want to stop, use onboarding.pause and say you will continue another time, with no guilt-trip.',
      'Match the humor level: off = no jokes, light = warm and plain, full = playful (the question wording above already fits).',
    ];
    if (task.profile === 'voice' && active) {
      lines.unshift(
        'This is the "First Day" interview: you are the new hire, interviewing your new boss. Keep it light and quick, about 1-2 minutes per chapter. When a chapter is done, say so and ask if they want to keep going.',
      );
    } else if (active && p.state !== 'Essentials') {
      lines.unshift(
        'You are still getting to know this person. Help with whatever they ask first. If the conversation is calm, ask one of the next questions at the end of your reply.',
      );
    } else {
      lines.unshift(
        'The interview is paused or optional now. Do not run it. Only ask one of these questions if the answer is needed for what you are doing right now (for example, a spending limit before an order).',
      );
    }
    return { title: 'Getting to know the boss (onboarding)', lines };
  }

  // ── helpers ──────────────────────────────────────────────────────────────

  async #compute(memberId: string) {
    const record = await this.repo.progress(memberId);
    const slots = await this.repo.slots(memberId);
    const answeredSlots = new Set(
      slots.filter((s) => s.memberId === null || s.memberId === memberId).map((s) => s.key),
    );
    const p = progress({
      answeredSlots,
      skips: await this.repo.skips(memberId),
      state: record.state,
      now: this.clock.now(),
    });
    if (p.state !== record.state) await this.repo.saveProgress(memberId, { state: p.state });
    return { record, p };
  }

  async #publish(memberId: string): Promise<OnboardingProgressDto> {
    const dto = await this.dto(memberId);
    this.hub.send(memberId, { type: 'onboarding.updated', progress: dto });
    return dto;
  }

  async #scheduleNudge(memberId: string, ignored: number, overrideHours?: number): Promise<void> {
    const queue = await this.ports.optional(QueuePort);
    if (!queue) return;
    const seconds = overrideHours ? overrideHours * 3600 : nudgeDelayDays(ignored) * 86_400;
    await this.repo.saveProgress(memberId, {
      nextNudgeAt: new Date(this.clock.now().getTime() + seconds * 1000),
    });
    await queue.send(
      NUDGE_QUEUE,
      { tenantId: this.tenant.tenantId, memberId },
      { delaySeconds: seconds, singletonKey: `nudge:${memberId}` },
    );
    this.#log.debug(`nudge for ${memberId} in ${seconds}s`);
  }
}

/** "business.teamSize" → "Business team size". */
const labelOf = (key: string) => {
  const words = key
    .replace(/\./g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};
