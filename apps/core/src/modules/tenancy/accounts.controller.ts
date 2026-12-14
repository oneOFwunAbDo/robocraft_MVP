import { type SessionDto, SignInBody, SignUpBody } from '@friday/contracts';
import { Body, Controller, Headers, HttpCode, Post } from '@nestjs/common';
import type { z } from 'zod';
import { ZodPipe } from '../../platform/http.js';
import { AccountsService } from './accounts.service.js';
import { bearerFrom } from './auth.guard.js';

/** Sign-up and sign-in; the only routes that need no session. */
@Controller('auth')
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Post('sign-up')
  signUp(@Body(new ZodPipe(SignUpBody)) body: z.output<typeof SignUpBody>): Promise<SessionDto> {
    return this.accounts.signUp(body);
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(@Headers('authorization') authorization?: string): Promise<SessionDto> {
    return this.accounts.refresh(bearerFrom(authorization));
  }

  @Post('sign-in')
  @HttpCode(200)
  signIn(@Body(new ZodPipe(SignInBody)) body: z.output<typeof SignInBody>): Promise<SessionDto> {
    return this.accounts.signIn(body);
  }
}
