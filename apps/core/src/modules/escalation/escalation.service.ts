import { QueuePort } from '@friday/adapter-kit';
import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Ports } from '../../platform/adapters.js';
import type { Clock } from '../../platform/clock.js';
import { APP_CONFIG, type AppConfig } from '../../platform/config.js';
import type { OutboxService } from '../../platform/outbox.service.js';
import type { RealtimeHub } from '../../platform/realtime-hub.js';
import type { TenantContext } from '../../platform/tenant-context.js';
import { OPEN } from '../approvals/approval.domain.js';
import { toApprovalDto } from '../approvals/approvals.repository.js';
import type { ApprovalsService } from '../approvals/approvals.service.js';
import type { CallsService } from '../calls/calls.service.js';
import type { ConversationService } from '../conversation/conversation.service.js';
import type { MemberNotifier } from '../notifications/member-notifier.js';
import type { TenancyService } from '../tenancy/tenancy.service.js';

export const ESCALATE_QUEUE = 'approval.escalate';
export const EXPIRE_QUEUE = 'approval.expire';

/** Steps of the escalation ladder (domain.md §6). */
export const STEPS = ['in-app', 'push', 'ring', 'next-member'] as const;

interface StepJob {
  tenantId: string;
  approvalId: string;
  step: number;
}

/**
 * The escalation ladder: in-app → push → ring → next approver → expire (do nothing).
 * Each step is a delayed durable job, so the ladder survives restarts. Every step re-reads the
 * approval and stops once it's decided.
 */
@Injectable()
export class EscalationService implements OnApplicationBootstrap {
  readonly #log = new Logger('Escalation');

  constructor(
    private readonly approvals: ApprovalsService,
    private readonly calls: CallsService,
    private readonly notifier: MemberNotifier,
    private readonly conversation: ConversationService,
    private readonly tenancy: TenancyService,
    private readonly hub: RealtimeHub,
    private readonly outbox: OutboxService,
    private readonly ports: Ports,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    this.outbox.subscribe('ApprovalRequested', (e) =>
      this.tenant.run({ tenantId: e.tenantId, memberId: null }, () => this.#start(e.approvalId)),
    );
    this.outbox.subscribe('CallMissed', (e) =>
      e.approvalId
        ? this.tenant.run({ tenantId: e.tenantId, memberId: null }, () =>
            this.#afterMissedCall(e.approvalId as string),
          )
        : Promise.resolve(),
    );
    const queue = await this.ports.optional(QueuePort);
    await queue?.work<StepJob>(ESCALATE_QUEUE, (job) =>
      this.tenant.run({ tenantId: job.data.tenantId, memberId: null }, () =>
        this.step(job.data.approvalId, job.data.step),
      ),
    );
    await queue?.work<{ tenantId: string; approvalId: string }>(EXPIRE_QUEUE, (job) =>
      this.tenant.run({ tenantId: job.data.tenantId, memberId: null }, () =>
        this.#expire(job.data.approvalId),
      ),
    );
  }

  async step(approvalId: string, step: number): Promise<void> {
    const approval = await this.approvals.find(approvalId);
    if (!approval || !OPEN.includes(approval.state) || approval.state === 'Confirming') return;
    if (approval.state === 'Ringing' && STEPS[step] !== 'next-member') return; // a call is in progress
    const approvers = await this.tenancy.approvers(approval.tenantId);
    const [primary, ...others] = approvers;
    if (!primary) return;

    switch (STEPS[step]) {
      case 'in-app': {
        const dto = toApprovalDto(approval);
        for (const m of approvers)
          this.hub.send(m.id, { type: 'approval.requested', approval: dto });
        await this.approvals.mark(approvalId, 'Notified', step);
        return this.#schedule(approvalId, step + 1, this.config.ESCALATION_PUSH_AFTER_S);
      }
      case 'push': {
        for (const m of approvers) {
          await this.notifier.push(m.id, {
            title: 'Friday needs your OK',
            body: approval.summary,
            priority: 'high',
            approvalId,
            data: { type: 'approval', approvalId },
          });
        }
        await this.approvals.mark(approvalId, 'Notified', step);
        return approval.urgency === 'high'
          ? this.#schedule(approvalId, step + 1, this.config.ESCALATION_RING_AFTER_S)
          : this.#schedule(approvalId, step + 2, this.config.ESCALATION_NEXT_MEMBER_AFTER_S);
      }
      case 'ring': {
        await this.approvals.mark(approvalId, 'Ringing', step);
        await this.calls.ring(primary.id, `You need to approve: ${approval.summary}`, approvalId);
        return; // the call's outcome continues the ladder (CallMissed)
      }
      case 'next-member': {
        await this.approvals.mark(approvalId, 'Notified', step);
        const next = others[0];
        if (next) {
          await this.conversation.post(
            next.id,
            'notice',
            `${primary.displayName} didn't answer. Friday needs an OK on: ${approval.summary}`,
          );
          await this.calls.ring(
            next.id,
            `${primary.displayName} didn't answer. You need to approve: ${approval.summary}`,
            approvalId,
          );
        }
        return; // after this, the approval waits until it expires (do nothing)
      }
    }
  }

  async #start(approvalId: string): Promise<void> {
    const approval = await this.approvals.find(approvalId);
    if (approval?.state !== 'Pending') return;
    await this.step(approvalId, 0);
    const queue = await this.ports.get(QueuePort);
    const delay = Math.max(
      0,
      Math.ceil((approval.expiresAt.getTime() - this.clock.now().getTime()) / 1000),
    );
    await queue.send(
      EXPIRE_QUEUE,
      { tenantId: this.tenant.tenantId, approvalId },
      { delaySeconds: delay, singletonKey: `expire:${approvalId}` },
    );
  }

  async #afterMissedCall(approvalId: string): Promise<void> {
    const approval = await this.approvals.find(approvalId);
    if (!approval || !OPEN.includes(approval.state)) return;
    await this.approvals.mark(approvalId, 'Notified', approval.escalationStep);
    const owner = (await this.tenancy.approvers(approval.tenantId))[0];
    if (owner)
      await this.conversation.post(
        owner.id,
        'notice',
        `I tried to call you about: ${approval.summary}. Approve or reject it here when you can.`,
      );
    if (STEPS[approval.escalationStep] === 'ring')
      await this.#schedule(approvalId, approval.escalationStep + 1, 0);
  }

  async #expire(approvalId: string): Promise<void> {
    if (await this.approvals.expire(approvalId))
      this.#log.log(`approval ${approvalId} expired: nothing was done`);
  }

  async #schedule(approvalId: string, step: number, delaySeconds: number): Promise<void> {
    if (step >= STEPS.length) return;
    const queue = await this.ports.get(QueuePort);
    await queue.send(
      ESCALATE_QUEUE,
      { tenantId: this.tenant.tenantId, approvalId, step } satisfies StepJob,
      { delaySeconds, singletonKey: `escalate:${approvalId}:${step}` },
    );
  }
}
