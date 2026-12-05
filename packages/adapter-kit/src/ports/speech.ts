import { definePort } from '../port.js';

export interface SpeechClip {
  /** A local audio file (OGG Opus where possible, the voice-note format). */
  readonly path: string;
  readonly mimeType: string;
  readonly durationMs: number | null;
}

/** Text to speech as an audio file, for voice messages. */
export interface SpeechPort {
  synthesize(text: string, lang: 'en' | 'ar'): Promise<SpeechClip>;
}
export const SpeechPort = definePort<SpeechPort>('speech');
