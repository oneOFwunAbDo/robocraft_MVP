import { definePort } from '../port.js';

export interface MailMessage {
  /** One or more addresses, comma separated. */
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly cc?: string | undefined;
  readonly replyTo?: string | undefined;
  /** Files to attach: paths already checked with shareableFile. */
  readonly attachments?: readonly string[] | undefined;
}

export interface MailReceipt {
  /** The provider's message id. */
  readonly id: string;
  /** Where the sent message can be seen (a test mailbox preview), if the provider offers one. */
  readonly link: string | null;
  readonly accepted: readonly string[];
}

/** Sends email on the business's behalf: SMTP, a mail API, or a test mailbox. */
export interface MailPort {
  send(message: MailMessage): Promise<MailReceipt>;
}
export const MailPort = definePort<MailPort>('mail');
