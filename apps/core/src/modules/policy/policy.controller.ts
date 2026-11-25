import { Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { UuidPipe } from '../../platform/http.js';
import { AuthGuard, CurrentPrincipal, type Principal, Roles } from '../tenancy/auth.guard.js';
import type { PolicyService } from './policy.service.js';

@Controller('policy')
@UseGuards(AuthGuard)
export class PolicyController {
  constructor(private readonly policy: PolicyService) {}

  @Get('rules')
  rules() {
    return this.policy.rules();
  }

  /** The summary-screen confirmation: only this makes a proposed rule active (ADR-0008). */
  @Post('rules/:id/confirm')
  @HttpCode(204)
  @Roles('owner', 'manager')
  async confirm(@Param('id', UuidPipe) id: string, @CurrentPrincipal() p: Principal) {
    await this.policy.confirm(id, p.member.id);
  }

  @Post('rules/:id/reject')
  @HttpCode(204)
  @Roles('owner', 'manager')
  async reject(@Param('id', UuidPipe) id: string) {
    await this.policy.reject(id);
  }
}
