import { z } from 'zod';

/** How fast Friday speaks on calls, as a multiple of the voice's natural pace. */
export const VOICE_SPEED = { min: 0.7, max: 1.3, step: 0.1, default: 0.9 } as const;

export const VoiceSettings = z.object({
  speed: z.number().min(VOICE_SPEED.min).max(VOICE_SPEED.max),
});
export type VoiceSettings = z.infer<typeof VoiceSettings>;
