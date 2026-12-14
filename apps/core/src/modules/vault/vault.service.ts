import { BrowserPort, defineTool, type PageTarget } from '@friday/adapter-kit';
import type { VaultEntryDto, VaultEntryInput } from '@friday/contracts';
import { Inject, Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import { ToolCatalog } from '../../platform/agent-extensions.js';
import { APP_CONFIG, type AppConfig } from '../../platform/config.js';
import { PrismaService } from '../../platform/prisma.service.js';
import { TenantContext } from '../../platform/tenant-context.js';
import { AuditService } from '../audit/audit.service.js';
import { cardBrand, seal, unseal, vaultKey } from './vault.crypto.js';

interface Card {
  name: string;
  number: string;
  expiry: string;
  cvc: string;
}
interface Login {
  username: string;
  password: string;
}

const target = z
  .object({
    ref: z.string().optional().describe('The ref of the field from the last page you read'),
    text: z.string().optional().describe("The field's visible label, if you have no ref"),
  })
  .refine((t) => t.ref || t.text, 'Give a ref or the visible label');
const toTarget = (t: { ref?: string | undefined; text?: string | undefined }): PageTarget => ({
  ...(t.ref ? { ref: t.ref } : {}),
  ...(t.text ? { text: t.text } : {}),
});

/** The host a page is on, without "www.". */
export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
};

/** A login for example.com may be filled on example.com and its subdomains, nowhere else. */
export const siteMatches = (host: string, site: string) => {
  const s = site.replace(/^www\./, '');
  return host === s || host.endsWith(`.${s}`);
};

/**
 * The owner's cards and logins. The owner adds them in the app; Friday can list their hints and
 * fill them into a web page, but never reads them: the values go from here straight to the page.
 */
@Injectable()
export class VaultService implements OnModuleInit {
  #key: Buffer | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
    private readonly audit: AuditService,
    private readonly tools: ToolCatalog,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onModuleInit(): void {
    this.#registerTools();
  }

  get #k(): Buffer {
    this.#key ??= vaultKey(process.env, this.config.NODE_ENV === 'production');
    return this.#key;
  }

  async list(): Promise<VaultEntryDto[]> {
    const rows = await this.prisma.db.vaultEntry.findMany({
      where: { tenantId: this.tenant.tenantId },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind as 'card' | 'login',
      label: r.label,
      hint: r.hint,
      site: r.site,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async add(input: VaultEntryInput, memberId: string): Promise<VaultEntryDto> {
    const secret: Card | Login =
      input.kind === 'card'
        ? { name: input.name, number: input.number, expiry: input.expiry, cvc: input.cvc }
        : { username: input.username, password: input.password };
    const hint =
      input.kind === 'card'
        ? `${cardBrand(input.number)} •••• ${input.number.slice(-4)}`
        : input.username;
    const row = await this.prisma.db.vaultEntry.create({
      data: {
        tenantId: this.tenant.tenantId,
        kind: input.kind,
        label: input.label,
        hint,
        site: input.kind === 'login' ? input.site : null,
        sealed: seal(this.#k, JSON.stringify(secret)),
        createdBy: memberId,
      },
    });
    await this.audit.record('vault.added', { entryId: row.id, kind: row.kind, label: row.label });
    return (await this.list()).find((e) => e.id === row.id) as VaultEntryDto;
  }

  async remove(id: string): Promise<void> {
    const { count } = await this.prisma.db.vaultEntry.deleteMany({
      where: { id, tenantId: this.tenant.tenantId },
    });
    if (!count) throw new NotFoundException('No such card or login');
    await this.audit.record('vault.removed', { entryId: id });
  }

  async #open<T extends Card | Login>(id: string, kind: 'card' | 'login') {
    const row = await this.prisma.db.vaultEntry.findFirst({
      where: { id, tenantId: this.tenant.tenantId, kind },
    });
    if (!row)
      throw new Error(
        `No saved ${kind} with that id. Use vault.list, or ask the owner to add one in Settings.`,
      );
    return { row, secret: JSON.parse(unseal(this.#k, row.sealed)) as T };
  }

  #registerTools(): void {
    const short = (s: { url: string; title: string; text: string }) => ({
      url: s.url,
      title: s.title,
      text: s.text.slice(0, 2500),
    });
    const pageOut = z.object({ url: z.string(), title: z.string(), text: z.string() });

    this.tools.register(
      defineTool({
        id: 'vault.list',
        description:
          'List the cards and logins the owner saved for you (Settings → Cards and logins). You see only a label and a hint, never the numbers or passwords; use browser.signIn and browser.pay to use them.',
        risk: 'T0_READ',
        latency: 'fast',
        input: z.object({}),
        output: z.object({
          entries: z.array(
            z.object({
              id: z.string(),
              kind: z.string(),
              label: z.string(),
              hint: z.string(),
              site: z.string().nullable(),
            }),
          ),
        }),
        run: async () => ({
          entries: (await this.list()).map(({ createdAt: _, ...e }) => e),
        }),
      }),
    );

    this.tools.register(
      defineTool({
        id: 'browser.signIn',
        description:
          "Sign in to a website with a login the owner saved, on the sign-in page that is open in the browser. Give the refs of the username and password fields from the last page you read. Works only on the site the login was saved for. If the site asks for a code sent to the owner's phone, ask them for it.",
        risk: 'T1_REVERSIBLE',
        latency: 'slow',
        requires: [BrowserPort],
        input: z.object({
          entryId: z.string(),
          username: target,
          password: target,
          submit: z.boolean().default(true),
        }),
        output: pageOut,
        run: async ({ entryId, username, password, submit }, ctx) => {
          const browser = await ctx.port(BrowserPort);
          const { row, secret } = await this.#open<Login>(entryId, 'login');
          const host = hostOf((await browser.snapshot()).url);
          if (!row.site || !siteMatches(host, row.site))
            throw new Error(
              `This login is for ${row.site}, but the open page is ${host || 'not a website'}. Open ${row.site} first.`,
            );
          await browser.type(toTarget(username), secret.username, { clear: true });
          const after = await browser.type(toTarget(password), secret.password, {
            clear: true,
            submit,
          });
          await this.audit.record('vault.used', { entryId, kind: 'login', site: row.site });
          return short(after);
        },
        describe: async ({ entryId }) => {
          const e = (await this.list()).find((x) => x.id === entryId);
          return `Sign in to ${e?.site ?? 'a website'} as ${e?.hint ?? 'the owner'}`;
        },
      }),
    );

    this.tools.register(
      defineTool({
        id: 'browser.pay',
        description:
          'Pay on the checkout page that is open in the browser with a card the owner saved: fills the card fields and presses the pay button. Give the refs of the fields and the button from the last page you read, and the exact total shown on the page. The owner approves the amount first. Only on https pages of the shop you meant to buy from.',
        risk: 'T2_FINANCIAL',
        latency: 'slow',
        requires: [BrowserPort],
        input: z.object({
          entryId: z.string().describe('A card id from vault.list'),
          merchant: z.string().min(2).max(80),
          what: z.string().min(2).max(200).describe('What is being bought'),
          amount: z.number().positive(),
          currency: z.string().length(3),
          fields: z.object({
            number: target,
            expiry: target,
            cvc: target,
            name: target.optional(),
          }),
          payButton: target,
        }),
        output: pageOut,
        spend: async ({ amount, currency }) => ({ amount, currency: currency.toUpperCase() }),
        run: async ({ entryId, fields, payButton }, ctx) => {
          const browser = await ctx.port(BrowserPort);
          const { secret } = await this.#open<Card>(entryId, 'card');
          const url = (await browser.snapshot()).url;
          if (!url.startsWith('https://'))
            throw new Error('Card details go only into a secure (https) checkout page.');
          const [mm, yy] = secret.expiry.split('/').map((s) => s.trim());
          await browser.type(toTarget(fields.number), secret.number, { clear: true });
          await browser.type(toTarget(fields.expiry), `${mm}/${(yy ?? '').slice(-2)}`, {
            clear: true,
          });
          await browser.type(toTarget(fields.cvc), secret.cvc, { clear: true });
          if (fields.name) await browser.type(toTarget(fields.name), secret.name, { clear: true });
          await browser.click(toTarget(payButton));
          // Payment pages take a moment to confirm.
          await new Promise((r) => setTimeout(r, 6000));
          const after = await browser.snapshot();
          await this.audit.record('vault.used', { entryId, kind: 'card', host: hostOf(url) });
          return short(after);
        },
        describe: async ({ entryId, merchant, what, amount, currency }) => {
          const e = (await this.list()).find((x) => x.id === entryId);
          return `Pay ${merchant} ${amount} ${currency.toUpperCase()} for ${what} with ${e?.hint ?? 'a saved card'}`;
        },
      }),
    );
  }
}
