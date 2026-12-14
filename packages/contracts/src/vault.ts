import { z } from 'zod';

/**
 * The owner's saved cards and logins. Secrets go in through the app only, are stored encrypted,
 * and come back out only as hints ("Visa •••• 4242"): never to the model, never to the app.
 */

export const VaultEntryDto = z.object({
  id: z.uuid(),
  kind: z.enum(['card', 'login']),
  label: z.string(),
  /** Safe to show: the card's brand and last four digits, or the login's username. */
  hint: z.string(),
  /** For logins: the site it belongs to. Friday fills it only on that site. */
  site: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type VaultEntryDto = z.infer<typeof VaultEntryDto>;

const label = z.string().trim().min(1).max(60);

export const CardInput = z.object({
  kind: z.literal('card'),
  label,
  name: z.string().trim().min(2).max(80),
  number: z
    .string()
    .transform((s) => s.replace(/[\s-]/g, ''))
    .pipe(z.string().regex(/^\d{12,19}$/, 'Card number should be 12 to 19 digits')),
  expiry: z
    .string()
    .trim()
    .regex(/^(0[1-9]|1[0-2])\s*\/\s*(\d{2}|\d{4})$/, 'Expiry as MM/YY'),
  cvc: z
    .string()
    .trim()
    .regex(/^\d{3,4}$/, 'CVC is 3 or 4 digits'),
});

export const LoginInput = z.object({
  kind: z.literal('login'),
  label,
  site: z
    .string()
    .trim()
    .min(3)
    .max(200)
    .transform((s) =>
      s
        .replace(/^https?:\/\//i, '')
        .replace(/\/.*$/, '')
        .toLowerCase(),
    ),
  username: z.string().trim().min(1).max(200),
  password: z.string().min(1).max(500),
});

export const VaultEntryInput = z.discriminatedUnion('kind', [CardInput, LoginInput]);
export type VaultEntryInput = z.infer<typeof VaultEntryInput>;
