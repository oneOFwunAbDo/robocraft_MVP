import type { MessageDto } from '@friday/contracts';
import { Injectable } from '@nestjs/common';
import type { RealtimeHub } from '../../platform/realtime-hub.js';
import type { ConversationRepository } from './conversation.repository.js';

@Injectable()
export class ConversationService {
  constructor(
    readonly repo: ConversationRepository,
    private readonly hub: RealtimeHub,
  ) {}

  defaultThread(memberId: string) {
    return this.repo.defaultThread(memberId);
  }

  /** Friday posts on its own (a result after approval, a scheduled report) and live clients see it. */
  async post(
    memberId: string,
    role: 'assistant' | 'notice',
    text: string,
    threadId?: string,
  ): Promise<MessageDto> {
    const thread = threadId ?? (await this.repo.defaultThread(memberId));
    const message = await this.repo.add(thread, role, text);
    this.hub.send(memberId, { type: 'message.created', message });
    return message;
  }
}
