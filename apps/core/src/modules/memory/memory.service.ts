import { defineTool } from '@friday/adapter-kit';
import type { MemoryDto } from '@friday/contracts';
import { Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import { ContextContributors, ToolCatalog } from '../../platform/agent-extensions.js';
import { PrismaService } from '../../platform/prisma.service.js';
import { TenantContext } from '../../platform/tenant-context.js';
import { AuditService } from '../audit/audit.service.js';
import { search } from './search.js';

/** All memories go into every conversation up to this size; past it, Friday searches them. */
const IN_PROMPT_CHARS = 8000;

const GUIDE = [
  'You keep a memory of the owner and the business across conversations. Use it: it is how you get to know them.',
  "Save a memory (memory.save) when they ask you to remember something, correct you, state a preference or a rule (always, never, I prefer), or tell you about a person and how to reach them. Also save what you learn that will clearly matter again. Confirm briefly that you'll remember.",
  'One fact per memory, in plain words, written about them ("Prefers updates in Arabic", "Ahmad Saleh, the flour supplier: WhatsApp +962791234567"). Don\'t save one-off tasks or things already remembered. Never save passwords, card numbers or codes: those go in the vault.',
  "If something changes, save the new fact with replaces set to the old memory's id. If they ask you to forget something, use memory.forget.",
  "When they name a person, reach them exactly as remembered (WhatsApp number, Discord username or link, email) instead of searching apps by name. If you don't know how, ask, then remember it.",
];

@Injectable()
export class MemoryService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
    private readonly tools: ToolCatalog,
    private readonly contributors: ContextContributors,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    this.#registerTools();
    this.contributors.register(15, async () => {
      const all = await this.list();
      const lines = [...GUIDE];
      if (all.length === 0) {
        lines.push('Nothing remembered yet.');
        return { title: 'Memory', lines };
      }
      lines.push('What you remember (oldest first):');
      let used = 0;
      let shown = 0;
      for (const m of [...all].reverse()) {
        const line = `- ${m.text} [${m.id}]`;
        if (used + line.length > IN_PROMPT_CHARS) break;
        lines.push(line);
        used += line.length;
        shown++;
      }
      if (shown < all.length)
        lines.push(`…${all.length - shown} older memories are not shown: use memory.search.`);
      return { title: 'Memory', lines };
    });
  }

  /** Newest first. */
  async list(): Promise<MemoryDto[]> {
    const rows = await this.prisma.db.memory.findMany({
      where: { tenantId: this.tenant.tenantId },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map(dto);
  }

  async remember(text: string, source: 'friday' | 'owner', replaces?: string): Promise<MemoryDto> {
    const clean = text.trim();
    if (replaces) {
      await this.#own(replaces);
      const row = await this.prisma.db.memory.update({
        where: { id: replaces },
        data: { text: clean, source },
      });
      await this.audit.record('memory.updated', { memoryId: row.id });
      return dto(row);
    }
    const same = await this.prisma.db.memory.findFirst({
      where: { tenantId: this.tenant.tenantId, text: { equals: clean, mode: 'insensitive' } },
    });
    if (same) return dto(same);
    const row = await this.prisma.db.memory.create({
      data: { tenantId: this.tenant.tenantId, memberId: this.tenant.memberId, text: clean, source },
    });
    await this.audit.record('memory.saved', { memoryId: row.id });
    return dto(row);
  }

  async edit(id: string, text: string): Promise<MemoryDto> {
    return this.remember(text, 'owner', id);
  }

  async forget(id: string): Promise<void> {
    await this.#own(id);
    await this.prisma.db.memory.delete({ where: { id } });
    await this.audit.record('memory.forgotten', { memoryId: id });
  }

  async #own(id: string) {
    const row = await this.prisma.db.memory.findFirst({
      where: { id, tenantId: this.tenant.tenantId },
    });
    if (!row) throw new NotFoundException('No such memory');
    return row;
  }

  #registerTools(): void {
    const view = z.object({ id: z.string(), text: z.string() });
    this.tools.register(
      defineTool({
        id: 'memory.save',
        description:
          'Remember something for future conversations: a preference, a correction, a rule, a person and how to reach them. One fact, in plain words.',
        risk: 'T1_REVERSIBLE',
        latency: 'fast',
        input: z.object({
          text: z.string().min(3).max(500),
          replaces: z.string().optional().describe('Id of a memory this one updates'),
        }),
        output: view,
        run: async ({ text, replaces }) => {
          const m = await this.remember(text, 'friday', replaces);
          return { id: m.id, text: m.text };
        },
        describe: async ({ text }) => `Remember: ${text}`,
      }),
    );
    this.tools.register(
      defineTool({
        id: 'memory.search',
        description: 'Search older memories by words, e.g. a name, a supplier, a topic.',
        risk: 'T0_READ',
        latency: 'fast',
        input: z.object({ query: z.string().min(1).max(200) }),
        output: z.object({ memories: z.array(view) }),
        run: async ({ query }) => ({
          memories: search(query, await this.list()).map((m) => ({ id: m.id, text: m.text })),
        }),
      }),
    );
    this.tools.register(
      defineTool({
        id: 'memory.forget',
        description: 'Forget a memory, by its id, when the owner asks or it is no longer true.',
        risk: 'T1_REVERSIBLE',
        latency: 'fast',
        input: z.object({ id: z.string() }),
        output: z.object({ forgotten: z.literal(true) }),
        run: async ({ id }) => {
          await this.forget(id);
          return { forgotten: true as const };
        },
      }),
    );
  }
}

function dto(row: {
  id: string;
  text: string;
  source: string;
  createdAt: Date;
  updatedAt: Date;
}): MemoryDto {
  return {
    id: row.id,
    text: row.text,
    source: row.source === 'owner' ? 'owner' : 'friday',
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
