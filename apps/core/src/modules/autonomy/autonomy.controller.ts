import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { ZodPipe } from '../../platform/http.js';
import { AuthGuard, Roles } from '../tenancy/auth.guard.js';
import type { AutonomyService } from './autonomy.service.js';

const RunBody = z.object({ goal: z.string().min(5).max(2000).optional() });
const ScheduleBody = z.object({
  enabled: z.boolean(),
  hour: z.number().int().min(0).max(23).default(9),
});

@Controller('autonomy')
@UseGuards(AuthGuard)
@Roles('owner', 'manager')
export class AutonomyController {
  constructor(private readonly autonomy: AutonomyService) {}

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
