import { type MemoryDto, MemoryInput } from '@friday/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { z } from 'zod';
import { ZodPipe } from '../../platform/http.js';
import { AuthGuard } from '../tenancy/auth.guard.js';
import { MemoryService } from './memory.service.js';

/** What Friday remembers, for the owner to see, add to, correct and delete. */
@Controller('memories')
@UseGuards(AuthGuard)
export class MemoryController {
  constructor(private readonly memory: MemoryService) {}

  @Get()
  list(): Promise<MemoryDto[]> {
    return this.memory.list();
  }

  @Post()
  add(@Body(new ZodPipe(MemoryInput)) body: z.output<typeof MemoryInput>): Promise<MemoryDto> {
    return this.memory.remember(body.text, 'owner');
  }

  @Patch(':id')
  edit(
    @Param('id') id: string,
    @Body(new ZodPipe(MemoryInput)) body: z.output<typeof MemoryInput>,
  ): Promise<MemoryDto> {
    return this.memory.edit(id, body.text);
  }

  @Delete(':id')
  @HttpCode(204)
  forget(@Param('id') id: string): Promise<void> {
    return this.memory.forget(id);
  }
}
