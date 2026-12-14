import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { ZodPipe } from '../../platform/http.js';
import { AuthGuard, Roles } from '../tenancy/auth.guard.js';
import { AutonomyService } from './autonomy.service.js';
import { InboxWatcher } from './inbox-watcher.service.js';
import { RoutinesService } from './routines.service.js';

const RunBody = z.object({ goal: z.string().min(5).max(2000).optional() });
const ScheduleBody = z.object({
  enabled: z.boolean(),
  hour: z.number().int().min(0).max(23).default(9),
});
const WatchBody = z.object({ everyMinutes: z.number().int().min(0).max(1440) });

@Controller('autonomy')
@UseGuards(AuthGuard)
@Roles('owner', 'manager')
export class AutonomyController {
  constructor(
    private readonly autonomy: AutonomyService,
    private readonly routines: RoutinesService,
    private readonly inbox: InboxWatcher,
  ) {}

  /** The message listener: minutes between checks, or null when off. */
  @Get('inbox-watch')
  async inboxWatch() {
    return { everyMinutes: await this.inbox.every() };
  }

  @Post('inbox-watch')
  async setInboxWatch(@Body(new ZodPipe(WatchBody)) body: z.infer<typeof WatchBody>) {
    return { everyMinutes: await this.inbox.set(body.everyMinutes) };
  }

  /** Checks for new messages now, for the "check now" button. */
  @Post('inbox-watch/check')
  async checkInbox() {
    return { new: (await this.inbox.check()).length };
  }

  @Get('routines')
  listRoutines() {
    return this.routines.list();
  }

  @Delete('routines/:id')
  @HttpCode(204)
  async removeRoutine(@Param('id') id: string) {
    if (!(await this.routines.remove(id))) throw new NotFoundException('No such routine');
  }

  /** Runs the business review now, in the background. The report arrives in the chat. */
  @Post('review')
  @HttpCode(202)
  async review(@Body(new ZodPipe(RunBody)) body: z.infer<typeof RunBody>) {
    await this.autonomy.queueReview(body.goal);
    return { queued: true };
  }

  @Post('daily-review')
  @HttpCode(204)
  async schedule(@Body(new ZodPipe(ScheduleBody)) body: z.infer<typeof ScheduleBody>) {
    await this.autonomy.setDailyReview(body.enabled, body.hour);
  }
}
