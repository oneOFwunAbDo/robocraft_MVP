import { type MeDto, RegisterDeviceBody } from '@friday/contracts';
import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ZodPipe } from '../../platform/http.js';
import type { AuditService } from '../audit/audit.service.js';
import type { ConversationService } from '../conversation/conversation.service.js';
import { AuthGuard, CurrentPrincipal, type Principal, Roles } from '../tenancy/auth.guard.js';
import type { TenancyService } from '../tenancy/tenancy.service.js';

@Controller()
@UseGuards(AuthGuard)
export class AccountController {
  constructor(
    private readonly tenancy: TenancyService,
    private readonly conversation: ConversationService,
    private readonly audit: AuditService,
  ) {}

  @Get('me')
  async me(@CurrentPrincipal() p: Principal): Promise<MeDto> {
    const member = await this.tenancy.member(p.tenant.id, p.member.id);
    return {
      tenant: p.tenant,
      member: {
        id: member.id,
        role: member.role,
        displayName: member.displayName,
        locale: member.locale,
      },
      defaultThreadId: await this.conversation.defaultThread(p.member.id),
    };
  }

  /** The app registers its FCM token so Friday can ring it (flows.md §3). */
  @Post('me/devices')
  @HttpCode(204)
  async device(
    @Body(new ZodPipe(RegisterDeviceBody)) body: RegisterDeviceBody,
    @CurrentPrincipal() p: Principal,
  ) {
    await this.tenancy.registerDevice(p.tenant.id, p.member.id, body);
  }

  @Get('audit')
  @Roles('owner', 'manager')
  recent() {
    return this.audit.recent(100);
  }
}
