import type { HumorLevel, OnboardingState } from '@friday/contracts';
import { Injectable } from '@nestjs/common';
import type { PrismaService } from '../../platform/prisma.service.js';
import type { TenantContext } from '../../platform/tenant-context.js';
import type { Skip } from './onboarding.domain.js';

export interface ProgressRecord {
  readonly memberId: string;
  readonly state: OnboardingState;
  readonly humorLevel: HumorLevel | null;
  readonly trustXp: number;
  readonly ignoredNudges: number;
  readonly nextNudgeAt: Date | null;
}

export interface SlotRecord {
  readonly key: string;
  readonly value: unknown;
  readonly memberId: string | null;
  readonly source: string;
}

/** Slots starting with "member." belong to one person; everything else to the business. */
export const isMemberSlot = (key: string) => key.startsWith('member.');

@Injectable()
export class OnboardingRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
  ) {}

  async progress(memberId: string): Promise<ProgressRecord> {
    const tenantId = this.tenant.tenantId;
    const row = await this.prisma.db.onboardingProgress.upsert({
      where: { memberId },
      create: { memberId, tenantId, state: 'NotStarted' },
      update: {},
    });
    if (row.tenantId !== tenantId) throw new Error('Member belongs to another tenant');
    return row as ProgressRecord;
  }

  async saveProgress(
    memberId: string,
    data: Partial<
      Pick<ProgressRecord, 'state' | 'humorLevel' | 'trustXp' | 'ignoredNudges' | 'nextNudgeAt'>
    > & {
      pausedAt?: Date | null;
    },
  ): Promise<void> {
    await this.prisma.db.onboardingProgress.updateMany({
      where: { memberId, tenantId: this.tenant.tenantId },
      data,
    });
  }

  /** Slots visible to this member: the business's, plus their own. */
  async slots(memberId: string | null): Promise<SlotRecord[]> {
    const rows = await this.prisma.db.profileSlot.findMany({
      where: {
        tenantId: this.tenant.tenantId,
        OR: [{ memberId: null }, ...(memberId ? [{ memberId }] : [])],
      },
      orderBy: { key: 'asc' },
    });
    return rows.map((r) => ({
      key: r.key,
      value: r.value,
      memberId: r.memberId,
      source: r.source,
    }));
  }

  async setSlot(
    memberId: string,
    key: string,
    value: unknown,
    source: string,
    confidence = 1,
  ): Promise<void> {
    const tenantId = this.tenant.tenantId;
    const owner = isMemberSlot(key) ? memberId : null;
    const json = JSON.parse(JSON.stringify(value));
    // Prisma can't upsert on a unique key with a NULL column, so find then write.
    const existing = await this.prisma.db.profileSlot.findFirst({
      where: { tenantId, memberId: owner, key },
      select: { id: true },
    });
    if (existing) {
      await this.prisma.db.profileSlot.update({
        where: { id: existing.id },
        data: { value: json, source, confidence },
      });
    } else {
      await this.prisma.db.profileSlot.create({
        data: { tenantId, memberId: owner, key, value: json, source, confidence },
      });
    }
  }

  async log(memberId: string, questionId: string, channel: string, outcome: string): Promise<void> {
    await this.prisma.db.questionLog.create({
      data: { tenantId: this.tenant.tenantId, memberId, questionId, channel, outcome },
    });
  }

  /** The latest skip per question, unless it was answered after. */
  async skips(memberId: string): Promise<Map<string, Skip>> {
    const rows = await this.prisma.db.questionLog.findMany({
      where: {
        tenantId: this.tenant.tenantId,
        memberId,
        outcome: { in: ['skipped', 'deferred', 'answered'] },
      },
      orderBy: { id: 'asc' },
    });
    const map = new Map<string, Skip>();
    for (const r of rows) {
      if (r.outcome === 'answered') map.delete(r.questionId);
      else map.set(r.questionId, { mode: r.outcome === 'skipped' ? 'never' : 'later', at: r.at });
    }
    return map;
  }
}
