import { Controller, ForbiddenException, Get, Param, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { UuidPipe, ZodPipe } from '../../platform/http.js';
import { AuthGuard, CurrentPrincipal, type Principal } from '../tenancy/auth.guard.js';
import type { ConversationRepository } from './conversation.repository.js';

const Page = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  before: z.iso.datetime().optional(),
});

@Controller('threads')
@UseGuards(AuthGuard)
export class ConversationController {
  constructor(private readonly repo: ConversationRepository) {}

  @Get(':id/messages')
  async messages(
    @Param('id', UuidPipe) id: string,
    @Query(new ZodPipe(Page)) page: z.infer<typeof Page>,
    @CurrentPrincipal() p: Principal,
  ) {
    const owner = await this.repo.threadOwner(id);
    if (!owner || (owner.memberId !== p.member.id && p.member.role === 'staff'))
      throw new ForbiddenException();
    return this.repo.recent(id, page.limit, page.before ? new Date(page.before) : undefined);
  }
}
