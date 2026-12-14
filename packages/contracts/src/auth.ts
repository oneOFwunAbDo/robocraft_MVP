import { z } from 'zod';

const email = z
  .email('Enter a valid email')
  .max(200)
  .transform((e) => e.trim().toLowerCase());

/** Create an account and the business it runs. */
export const SignUpBody = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(60),
  businessName: z.string().trim().min(1, 'Enter your business name').max(80),
  email,
  password: z.string().min(8, 'Use at least 8 characters').max(200),
});
export type SignUpBody = z.input<typeof SignUpBody>;

export const SignInBody = z.object({
  email,
  password: z.string().min(1, 'Enter your password').max(200),
});
export type SignInBody = z.input<typeof SignInBody>;

/** A session: send it as "Authorization: Bearer <token>" until it expires. */
export const SessionDto = z.object({ token: z.string(), expiresAt: z.iso.datetime() });
export type SessionDto = z.infer<typeof SessionDto>;
