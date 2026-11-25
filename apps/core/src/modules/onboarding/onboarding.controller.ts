import { OnboardingAnswerBody, OnboardingSkipBody } from '@friday/contracts';
import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ZodPipe } from '../../platform/http.js';
import { AuthGuard, CurrentPrincipal, type Principal } from '../tenancy/auth.guard.js';
import type { OnboardingService } from './onboarding.service.js';

/** Card play in the app and web: the same game without the LLM in the loop. */
@Controller('onboarding')
@UseGuards(AuthGuard)
export class OnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  @Get()
  progress(@CurrentPrincipal() p: Principal) {
    return this.onboarding.dto(p.member.id);
  }

  @Post('answers')
  answer(
    @Body(new ZodPipe(OnboardingAnswerBody)) body: OnboardingAnswerBody,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.onboarding.answer(p.member.id, body.questionId, body.value, body.channel);
  }

  @Post('skip')
  skip(
    @Body(new ZodPipe(OnboardingSkipBody)) body: OnboardingSkipBody,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.onboarding.skip(p.member.id, body.questionId, body.mode, 'card');
  }

  @Post('pause')
  pause(@CurrentPrincipal() p: Principal) {
    return this.onboarding.pause(p.member.id);
  }

  @Post('resume')
  resume(@CurrentPrincipal() p: Principal) {
    return this.onboarding.resume(p.member.id);
  }
}
