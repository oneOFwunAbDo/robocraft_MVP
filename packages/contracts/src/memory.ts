import { z } from 'zod';

/** One thing Friday remembers, in plain words: "Prefers updates in Arabic". */
export const MemoryInput = z.object({
  text: z.string().trim().min(3, 'Write a little more').max(500, 'Keep it under 500 characters'),
});
export type MemoryInput = z.input<typeof MemoryInput>;

export const MemoryDto = z.object({
  id: z.string(),
  text: z.string(),
  /** "friday" when learned in conversation, "owner" when added in the app. */
  source: z.enum(['friday', 'owner']),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MemoryDto = z.infer<typeof MemoryDto>;
