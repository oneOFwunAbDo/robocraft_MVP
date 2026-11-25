import { defineTool, MediaPort, QueuePort, RingPort } from '@friday/adapter-kit';
import type { CallJoinDto } from '@friday/contracts';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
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
import { APP_CONFIG, type AppConfig } from '../../platform/config.js';
import type { OutboxService } from '../../platform/outbox.service.js';
import type { PrismaService } from '../../platform/prisma.service.js';
import type { RealtimeHub } from '../../platform/realtime-hub.js';
import type { TenantContext } from '../../platform/tenant-context.js';
import type { AgentRuntime } from '../agent/agent-runtime.service.js';
import type { TaskRepository } from '../agent/task.repository.js';
import { OPEN } from '../approvals/approval.domain.js';
import type { ApprovalsService } from '../approvals/approvals.service.js';
import type { AuditService } from '../audit/audit.service.js';
import type { ConversationRepository } from '../conversation/conversation.repository.js';
import type { OnboardingService } from '../onboarding/onboarding.service.js';
import type { TenancyService } from '../tenancy/tenancy.service.js';
import type { CallRecord, CallsRepository } from './calls.repository.js';

export const RING_TIMEOUT_QUEUE = 'call.ring-timeout';

@Injectable()
export class CallsService implements OnModuleInit, OnApplicationBootstrap {
  readonly #log = new Logger('Calls');

  constructor(
    private readonly repo: CallsRepository,
    private readonly agent: AgentRuntime,
    private readonly tasks: TaskRepository,
    private readonly approvals: ApprovalsService,
    private readonly onboarding: OnboardingService,
    private readonly tenancy: TenancyService,
    private readonly threads: ConversationRepository,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly hub: RealtimeHub,
    private readonly ports: Ports,
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
    private readonly tools: ToolCatalog,
    private readonly contributors: ContextContributors,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onModuleInit(): void {
    this.#registerDecisionTool();
    this.contributors.register(60, (task) => this.#callContext(task));
  }

  async onApplicationBootstrap(): Promise<void> {
    const queue = await this.ports.optional(QueuePort);
    await queue?.work<{ tenantId: string; callSessionId: string }>(RING_TIMEOUT_QUEUE, (job) =>
      this.tenant.run({ tenantId: job.data.tenantId, memberId: null }, () =>
        this.ringTimeout(job.data.callSessionId),
      ),
    );
  }

  find(id: string) {
    return this.repo.find(id);
  }

  findAnyTenant(id: string) {
    return this.repo.findAnyTenant(id);
  }

  /** The member calls Friday (flows.md §2). */
  async startInbound(memberId: string): Promise<CallJoinDto> {
    const onboardingState = await this.onboarding.start(memberId);
    const call = await this.prisma.transaction(async () => {
      const threadId = await this.threads.createThread(memberId, 'call', 'Call with Friday');
      const call = await this.repo.create({
        id: crypto.randomUUID(),
        memberId,
        threadId,
        direction: 'inbound',
        state: 'Connected',
        reason: null,
        approvalId: null,
      });
      await this.agent.startCall(
        memberId,
        threadId,
        call.id,
        `The person called Friday (onboarding: ${onboardingState}).`,
      );
      return call;
    });
    await this.audit.record('call.started', { callSessionId: call.id, direction: 'inbound' });
    return this.#join(call);
  }

  /** Friday calls the member (flows.md §3). Returns the call id. */
  async ring(memberId: string, reason: string, approvalId: string | null): Promise<string> {
    const call = await this.prisma.transaction(async () => {
      const threadId = await this.threads.createThread(memberId, 'call', 'Friday called');
      const call = await this.repo.create({
        id: crypto.randomUUID(),
        memberId,
        threadId,
        direction: 'outbound',
        state: 'Ringing',
        reason,
        approvalId,
      });
      await this.agent.startCall(
        memberId,
        threadId,
        call.id,
        `Friday called the person: ${reason}`,
      );
      return call;
    });
    // Every open app or web client rings…
    this.hub.send(memberId, { type: 'call.incoming', callSessionId: call.id, reason, approvalId });
    // …and so does the Android phone, even when the app is closed.
    const ringPort = await this.ports.optional(RingPort, this.tenant.tenantId);
    if (ringPort) {
      const deviceTokens = await this.tenancy.deviceTokens(
        this.tenant.tenantId,
        memberId,
        'android',
      );
      const result = await ringPort
        .ring({
          tenantId: this.tenant.tenantId,
          memberId,
          callSessionId: call.id,
          reason,
          deviceTokens,
          ...(approvalId ? { approvalId } : {}),
        })
        .catch((e: unknown) => ({ status: 'unreachable' as const, reason: String(e) }));
      if (result.status === 'unreachable')
        this.#log.warn(`ring ${call.id} unreachable: ${result.reason}`);
    }
    const queue = await this.ports.get(QueuePort);
    await queue.send(
      RING_TIMEOUT_QUEUE,
      { tenantId: this.tenant.tenantId, callSessionId: call.id },
      { delaySeconds: this.config.RING_TIMEOUT_S },
    );
    await this.audit.record(
      'call.ringing',
      { callSessionId: call.id, memberId, approvalId },
      'friday',
    );
    return call.id;
  }

  async answer(callSessionId: string, memberId: string): Promise<CallJoinDto> {
    const call = await this.#own(callSessionId, memberId);
    if (!(await this.repo.transition(call.id, 'Connected'))) {
      throw new BadRequestException(`Call is ${(await this.repo.find(call.id))?.state}`);
    }
    if (call.approvalId)
      await this.approvals.mark(call.approvalId, 'Ringing', 2).catch(() => false);
    this.hub.send(memberId, { type: 'call.updated', callSessionId: call.id, state: 'Connected' });
    return this.#join(call);
  }

  async decline(callSessionId: string, memberId: string): Promise<void> {
    const call = await this.#own(callSessionId, memberId);
    if (await this.repo.transition(call.id, 'Declined')) await this.#missed(call, 'Declined');
  }

  async ringTimeout(callSessionId: string): Promise<void> {
    const call = await this.repo.find(callSessionId);
    if (call && (await this.repo.transition(call.id, 'Missed'))) await this.#missed(call, 'Missed');
  }

  /** Hang-up from either side. A spoken "yes" left unconfirmed goes back to the ladder. */
  async end(callSessionId: string): Promise<void> {
    const call = await this.repo.find(callSessionId);
    if (!call || !(await this.repo.transition(call.id, 'Ended'))) return;
    this.hub.send(call.memberId, { type: 'call.updated', callSessionId: call.id, state: 'Ended' });
    const task = await this.tasks.findByCall(call.id);
    if (task)
      await this.tasks.save(task.taskId, {
        state: (await this.tasks.openApprovalsOf(task.taskId)) ? 'WaitingApproval' : 'Done',
      });
    if (call.approvalId) {
      const a = await this.approvals.find(call.approvalId);
      if (a && (a.state === 'Confirming' || a.state === 'Ringing'))
        await this.approvals.mark(call.approvalId, 'Notified', 3);
    }
    const media = await this.ports.optional(MediaPort, call.tenantId);
    await media?.endSession(call.room).catch(() => {});
    await this.audit.record('call.ended', { callSessionId: call.id });
  }

  async #missed(call: CallRecord, state: 'Missed' | 'Declined'): Promise<void> {
    this.hub.send(call.memberId, { type: 'call.updated', callSessionId: call.id, state });
    const ringPort = await this.ports.optional(RingPort, call.tenantId);
    await ringPort?.cancel(call.id).catch(() => {});
    await this.outbox.publish({
      type: 'CallMissed',
      tenantId: call.tenantId,
      callSessionId: call.id,
      approvalId: call.approvalId,
    });
    await this.audit.record(`call.${state.toLowerCase()}`, { callSessionId: call.id }, 'friday');
  }

  async #own(callSessionId: string, memberId: string): Promise<CallRecord> {
    const call = await this.repo.find(callSessionId);
    if (!call) throw new NotFoundException('No such call');
    if (call.memberId !== memberId) throw new ForbiddenException();
    return call;
  }

  /** LiveKit when a media adapter is bound; otherwise the browser does speech itself. */
  async #join(call: CallRecord): Promise<CallJoinDto> {
    const media = await this.ports.optional(MediaPort, call.tenantId);
    if (!media) return { callSessionId: call.id, mode: 'browser' };
    const member = await this.tenancy.member(call.tenantId, call.memberId);
    const session = await media.createSession({
      room: call.room,
      identity: `member-${member.id}`,
      name: member.displayName,
      metadata: {
        callSessionId: call.id,
        tenantId: call.tenantId,
        memberId: member.id,
        lang: member.locale,
      },
    });
    return { callSessionId: call.id, mode: 'livekit', livekit: session };
  }

  // ── agent integration ────────────────────────────────────────────────────

  #registerDecisionTool(): void {
    this.tools.register(
      defineTool({
        id: 'approvals.decide',
        description:
          "Record the person's spoken decision on a pending approval during this call. Only use it after they clearly said yes or no to that specific action.",
        risk: 'T0_READ',
        latency: 'fast',
        input: z.object({ approvalId: z.string(), decision: z.enum(['approve', 'reject']) }),
        output: z.object({ state: z.string(), instruction: z.string() }),
        run: async ({ approvalId, decision }, ctx) => {
          if (!ctx.memberId) throw new Error('No member on this call');
          const task = await this.tasks.find(ctx.taskId);
          const state = await this.approvals.decideByVoice(
            approvalId,
            decision,
            ctx.memberId,
            task?.callSessionId ?? null,
          );
          const instruction =
            state === 'Confirming'
              ? 'Because this involves money or something that cannot be undone, ask them to tap Confirm on their screen. It shows the details and asks for their fingerprint or PIN. Wait for it.'
              : state === 'Approved'
                ? 'Approved. Tell them you are on it.'
                : 'Rejected. Tell them you will not do it.';
          return { state, instruction };
        },
      }),
      (task) => task.profile === 'voice' && task.callSessionId !== null,
    );
  }

  async #callContext(task: TaskInfo) {
    if (task.profile !== 'voice' || !task.callSessionId) return null;
    const call = await this.repo.find(task.callSessionId);
    const open = await this.approvals.list(true);
    const lines: string[] = [];
    if (call?.direction === 'outbound' && call.reason)
      lines.push(`You called them. Reason: ${call.reason}`);
    if (call?.direction === 'inbound') lines.push('They called you.');
    for (const a of open.filter((x) => OPEN.includes(x.state))) {
      lines.push(`Pending approval ${a.id}: ${a.summary} (${a.state})`);
    }
    if (open.length) {
      lines.push(
        'If they decide on one of these, record it with approvals.decide using its id. If several are pending, make sure which one they mean.',
      );
    }
    return { title: 'This call', lines };
  }
}
