import type { MailMessage, MailPort, SupplierOrder } from '@friday/adapter-kit';
import { describe, expect, it } from 'vitest';
import { EmailSupplier, orderEmail } from './index.js';

const order: SupplierOrder = {
  orderId: '0193f2a4-1111-7000-8000-000000000000',
  supplier: 'Acme Supplies',
  contact: 'orders@acme.test',
  business: 'Sample Cafe',
  item: 'Paper cups',
  unit: 'box',
  qty: 12,
  unitPrice: 4.5,
  currency: 'JOD',
  deliveryDays: 2,
};

class FakeMail implements MailPort {
  sent: MailMessage[] = [];
  async send(m: MailMessage) {
    this.sent.push(m);
    return { id: 'm1', link: 'https://ethereal.email/message/abc', accepted: [m.to] };
  }
}

describe('email supplier', () => {
  it('writes a plain purchase order', () => {
    const { subject, text } = orderEmail(order);
    expect(subject).toBe('Purchase order 0193F2A4: 12 box Paper cups');
    expect(text).toContain('12 box of Paper cups');
    expect(text).toContain('total 54 JOD');
    expect(text).toContain('within 2 days');
  });

  it('emails the supplier and returns the link to the sent message', async () => {
    const mail = new FakeMail();
    const r = await new EmailSupplier(mail, () => new Date('2026-12-14T10:00:00Z')).placeOrder(
      order,
    );
    expect(mail.sent[0]?.to).toBe('orders@acme.test');
    expect(r).toEqual({
      reference: '0193F2A4',
      eta: '2026-12-16',
      link: 'https://ethereal.email/message/abc',
    });
  });

  it('refuses without an email address', async () => {
    await expect(
      new EmailSupplier(new FakeMail()).placeOrder({ ...order, contact: null }),
    ).rejects.toThrow(/No email address for Acme Supplies/);
  });
});
