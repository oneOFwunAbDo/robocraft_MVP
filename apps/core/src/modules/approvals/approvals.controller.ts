import { DecisionBody } from '@friday/contracts';
import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { UuidPipe, ZodPipe } from '../../platform/http.js';
import { AuthGuard, CurrentPrincipal, type Principal, Roles } from '../tenancy/auth.guard.js';
import { toApprovalDto } from './approvals.repository.js';
import type { ApprovalsService } from './approvals.service.js';

const ListQuery = z.object({ state: z.enum(['open', 'all']).default('open') });
const ConfirmBody = z.object({ decision: z.enum(['approve', 'reject']).default('approve') });

@Controller('approvals')
@UseGuards(AuthGuard)
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Get()
  async list(@Query(new ZodPipe(ListQuery)) q: z.infer<typeof ListQuery>) {
    return (await this.approvals.list(q.state === 'open')).map(toApprovalDto);
  }

  @Get(':id')
  async get(@Param('id', UuidPipe) id: string) {
    return toApprovalDto(await this.approvals.get(id));
  }

  @Post(':id/decision')
  @Roles('owner', 'manager')
  async decide(
    @Param('id', UuidPipe) id: string,
    @Body(new ZodPipe(DecisionBody)) body: DecisionBody,
    @CurrentPrincipal() p: Principal,
  ) {
    const a = await this.approvals.decide(id, body.decision, p.member.id, body.channel);
    return a ? toApprovalDto(a) : null;
  }

  /** The tap behind device unlock that finishes a spoken "yes" (ADR-0009). */
  @Post(':id/confirm')
  @Roles('owner', 'manager')
  async confirm(
    @Param('id', UuidPipe) id: string,
    @Body(new ZodPipe(ConfirmBody)) body: z.infer<typeof ConfirmBody>,
    @CurrentPrincipal() p: Principal,
  ) {
    const a = await this.approvals.confirm(id, p.member.id, body.decision);
    return a ? toApprovalDto(a) : null;
  }
}
