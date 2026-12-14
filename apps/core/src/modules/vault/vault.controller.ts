import { VaultEntryInput } from '@friday/contracts';
import { Body, Controller, Delete, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { UuidPipe, ZodPipe } from '../../platform/http.js';
import { AuthGuard, CurrentPrincipal, type Principal, Roles } from '../tenancy/auth.guard.js';
import { VaultService } from './vault.service.js';

/** Cards and logins: owner only. Secrets come in here and never go back out. */
@Controller('vault')
@UseGuards(AuthGuard)
@Roles('owner')
export class VaultController {
  constructor(private readonly vault: VaultService) {}

  @Get()
  list() {
    return this.vault.list();
  }

  @Post()
  add(@Body(new ZodPipe(VaultEntryInput)) body: VaultEntryInput, @CurrentPrincipal() p: Principal) {
    return this.vault.add(body, p.member.id);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', UuidPipe) id: string) {
    await this.vault.remove(id);
  }
}
