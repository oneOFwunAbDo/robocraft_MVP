import { QueuePort } from '@friday/adapter-kit';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { Ports } from '../../platform/adapters.js';
import { TenantContext } from '../../platform/tenant-context.js';
import { AgentRuntime } from '../agent/agent-runtime.service.js';
import { AuditService } from '../audit/audit.service.js';
import { TenancyService } from '../tenancy/tenancy.service.js';

export const REVIEW_QUEUE = 'autonomy.review';

export const DAILY_REVIEW_GOAL = `Daily business review. Look at what needs attention today, using what is connected:
- Stock: check the stock list for anything running low. For each low item, get a quote and order what is needed to get back to its target level. You may place orders: the system asks the owner when an order needs approval. If the stock list is empty, order nothing; the business may not keep stock, so just mention once that you can track it if they want.
- Weather: if you know the business's city, check the forecast for the next few days. It can change demand and deliveries, so adjust quantities when it matters and say why.
- Messages: if WhatsApp or email is connected, check for unread messages from customers, suppliers or staff that need the owner, and sum them up. Don't reply to anyone unless the owner asked you to.
Finish with a short report for the owner: what you checked, what you did or asked approval for, and anything they should know or decide.`;

/** Autonomy sources (domain.md §4): schedules and on-demand runs, each a background task. */
@Injectable()
export class AutonomyService implements OnApplicationBootstrap {
  constructor(
    private readonly agent: AgentRuntime,
    private readonly tenancy: TenancyService,
    private readonly audit: AuditService,
    private readonly ports: Ports,
    private readonly tenant: TenantContext,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const queue = await this.ports.optional(QueuePort);
    await queue?.work<{ tenantId: string; goal?: string }>(REVIEW_QUEUE, (job) =>
      this.tenant.run({ tenantId: job.data.tenantId, memberId: null }, async () => {
        await this.review(job.data.goal);
      }),
    );
  }

  async review(goal = DAILY_REVIEW_GOAL) {
    const owner = await this.tenancy.owner(this.tenant.tenantId);
    await this.audit.record('autonomy.review', { goal: goal.slice(0, 200) }, 'system');
    return this.agent.runBackground('schedule', owner?.id ?? null, goal);
  }

  /** Queues a review now, for the "run it now" button. */
  async queueReview(goal?: string): Promise<void> {
    const queue = await this.ports.get(QueuePort);
    await queue.send(REVIEW_QUEUE, { tenantId: this.tenant.tenantId, ...(goal ? { goal } : {}) });
  }

  /** Daily at `hour` in the tenant's timezone. */
  async setDailyReview(enabled: boolean, hour = 9): Promise<void> {
    const queue = await this.ports.get(QueuePort);
    const tenant = await this.tenancy.tenant(this.tenant.tenantId);
    if (enabled) {
      await queue.schedule(
        REVIEW_QUEUE,
        tenant.id,
        `0 ${hour} * * *`,
        { tenantId: tenant.id },
        { tz: tenant.timezone },
      );
    } else {
      await queue.unschedule(REVIEW_QUEUE, tenant.id);
    }
    await this.audit.record('autonomy.daily-review', { enabled, hour });
  }
}
