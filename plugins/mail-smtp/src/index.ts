import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  defineAdapter,
  definePlugin,
  defineTool,
  type MailMessage,
  MailPort,
  type MailReceipt,
  mediaType,
  type SupplierOrder,
  SupplierPort,
  type SupplierReceipt,
  shareableFile,
} from '@friday/adapter-kit';
import nodemailer, { type Transporter } from 'nodemailer';
import { z } from 'zod';

export interface SmtpOptions {
  readonly host?: string | undefined;
  readonly port: number;
  readonly secure: boolean;
  readonly user?: string | undefined;
  readonly pass?: string | undefined;
  readonly from?: string | undefined;
  /** Where the Ethereal test account is kept between runs, so it stays one mailbox. */
  readonly etherealFile: string;
}

interface EtherealAccount {
  user: string;
  pass: string;
  host: string;
  port: number;
  secure: boolean;
}

/**
 * Sends real email over SMTP. With no SMTP server configured it uses an Ethereal test mailbox
 * (a real SMTP service by the Nodemailer project that keeps messages instead of delivering them),
 * so every message can still be opened and checked at its preview link.
 */
export class SmtpMail implements MailPort {
  #transport: Promise<{ transport: Transporter; from: string; ethereal: boolean }> | null = null;

  constructor(private readonly options: SmtpOptions) {}

  /** The test mailbox login, when Ethereal is in use (for the README and the logs). */
  async mailbox(): Promise<{ user: string; pass: string; web: string } | null> {
    const t = await this.#ready();
    if (!t.ethereal) return null;
    const account = await this.#ethereal();
    return { user: account.user, pass: account.pass, web: 'https://ethereal.email/login' };
  }

  async send(message: MailMessage): Promise<MailReceipt> {
    const { transport, from, ethereal } = await this.#ready();
    const info = await transport.sendMail({
      from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      ...(message.cc ? { cc: message.cc } : {}),
      ...(message.replyTo ? { replyTo: message.replyTo } : {}),
      ...(message.attachments?.length
        ? {
            attachments: message.attachments.map((path) => ({
              path,
              contentType: mediaType(path),
            })),
          }
        : {}),
    });
    const link = ethereal ? nodemailer.getTestMessageUrl(info) || null : null;
    return {
      id: String(info.messageId ?? ''),
      link: typeof link === 'string' ? link : null,
      accepted: ((info.accepted ?? []) as (string | { address: string })[]).map((a) =>
        typeof a === 'string' ? a : a.address,
      ),
    };
  }

  #ready() {
    if (!this.#transport) {
      this.#transport = this.#build().catch((error) => {
        this.#transport = null;
        throw error;
      });
    }
    return this.#transport;
  }

  async #build() {
    const o = this.options;
    if (o.host) {
      return {
        transport: nodemailer.createTransport({
          host: o.host,
          port: o.port,
          secure: o.secure,
          ...(o.user ? { auth: { user: o.user, pass: o.pass ?? '' } } : {}),
        }),
        from: o.from ?? o.user ?? 'friday@localhost',
        ethereal: false,
      };
    }
    const a = await this.#ethereal();
    return {
      transport: nodemailer.createTransport({
        host: a.host,
        port: a.port,
        secure: a.secure,
        auth: { user: a.user, pass: a.pass },
      }),
      from: `"Friday" <${a.user}>`,
      ethereal: true,
    };
  }

  async #ethereal(): Promise<EtherealAccount> {
    try {
      return JSON.parse(await readFile(this.options.etherealFile, 'utf8')) as EtherealAccount;
    } catch {
      const t = await nodemailer.createTestAccount();
      const account = {
        user: t.user,
        pass: t.pass,
        host: t.smtp.host,
        port: t.smtp.port,
        secure: t.smtp.secure,
      };
      await mkdir(dirname(this.options.etherealFile), { recursive: true });
      await writeFile(this.options.etherealFile, JSON.stringify(account, null, 2), { mode: 0o600 });
      return account;
    }
  }
}

const fmt = (n: number) => String(Math.round(n * 1000) / 1000);

/** The purchase order email, in plain words a supplier can answer. */
export function orderEmail(order: SupplierOrder): { subject: string; text: string } {
  const ref = order.orderId.slice(0, 8).toUpperCase();
  const price =
    order.unitPrice === null
      ? 'Price: as agreed (please confirm in your reply).'
      : `Price: ${fmt(order.unitPrice)} ${order.currency} per ${order.unit}, total ${fmt(order.unitPrice * order.qty)} ${order.currency}.`;
  const when =
    order.deliveryDays === null
      ? 'Delivery: as soon as you can, please tell us the date.'
      : `Delivery: within ${order.deliveryDays} day${order.deliveryDays === 1 ? '' : 's'}, as usual.`;
  return {
    subject: `Purchase order ${ref}: ${fmt(order.qty)} ${order.unit} ${order.item}`,
    text: [
      `Hello ${order.supplier},`,
      '',
      `${order.business} would like to order:`,
      '',
      `  ${fmt(order.qty)} ${order.unit} of ${order.item}`,
      '',
      price,
      when,
      `Order reference: ${ref}`,
      '',
      'Please reply to confirm the order and the delivery date.',
      '',
      'Thank you,',
      `${order.business}`,
      '(sent by Friday, after the owner approved it)',
    ].join('\n'),
  };
}

/** Sends purchase orders to the supplier by email, through MailPort. */
export class EmailSupplier implements SupplierPort {
  constructor(
    private readonly mail: MailPort,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async placeOrder(order: SupplierOrder): Promise<SupplierReceipt> {
    if (order.qty <= 0) throw new Error('Quantity must be positive');
    if (!order.contact?.includes('@'))
      throw new Error(
        `No email address for ${order.supplier}. Ask the owner for it and save it on the item (supplierEmail).`,
      );
    const { subject, text } = orderEmail(order);
    const sent = await this.mail.send({ to: order.contact, subject, text });
    const eta =
      order.deliveryDays === null
        ? null
        : new Date(this.now().getTime() + order.deliveryDays * 86_400_000)
            .toISOString()
            .slice(0, 10);
    return { reference: order.orderId.slice(0, 8).toUpperCase(), eta, link: sent.link };
  }
}

const bool = z
  .union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')])
  .default(false);

const sendTool = defineTool({
  id: 'mail.send',
  description:
    "Send an email in the business's name (to a supplier, a customer, the accountant), with files attached if asked. Write it the way the owner would. Returns a link where the sent email can be checked, when there is one: share it with the owner.",
  risk: 'T1_MESSAGE',
  latency: 'fast',
  requires: [MailPort],
  input: z.object({
    to: z.string().min(3).max(300).describe('One or more addresses, comma separated'),
    cc: z.string().max(300).optional(),
    subject: z.string().min(1).max(200),
    text: z.string().min(1).max(20_000),
    files: z
      .array(z.string().min(3).max(500))
      .max(5)
      .optional()
      .describe('Files to attach, from a Downloads folder (Windows paths are fine)'),
  }),
  output: z.object({
    sent: z.literal(true),
    to: z.string(),
    link: z.string().nullable(),
    attached: z.number(),
  }),
  run: async ({ to, cc, subject, text, files = [] }, ctx) => {
    // Most mail servers refuse messages over 25 MB.
    const attachments = await Promise.all(files.map((f) => shareableFile(f, 25 * 1024 * 1024)));
    const r = await (await ctx.port(MailPort)).send({ to, cc, subject, text, attachments });
    return { sent: true as const, to, link: r.link, attached: attachments.length };
  },
  describe: async ({ to, subject, files = [] }) =>
    `Email ${to}: "${subject}"${files.length ? ` + ${files.map((f) => f.split(/[\\/]/).pop()).join(', ')}` : ''}`,
});

export default definePlugin({
  id: 'mail-smtp',
  version: '0.1.0',
  factories: [
    defineAdapter({
      port: MailPort,
      id: 'smtp',
      configSchema: z.object({
        host: z.string().optional(),
        port: z.coerce.number().int().min(1).max(65535).default(587),
        secure: bool,
        user: z.string().optional(),
        pass: z.string().optional(),
        from: z.string().optional(),
        etherealFile: z.string().default(join(homedir(), '.friday', 'ethereal.json')),
      }),
      create: (cfg) => new SmtpMail(cfg),
    }),
    defineAdapter({
      port: SupplierPort,
      id: 'email',
      configSchema: z.object({}),
      create: async (_cfg, ctx) => new EmailSupplier(await ctx.resolve(MailPort)),
    }),
  ],
  tools: [sendTool],
});
