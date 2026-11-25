/** Thin wrappers over the Web Speech API (browser call mode, ADR-0003 fallback without LiveKit). */

interface RecognitionResult {
  readonly isFinal: boolean;
  readonly 0: { readonly transcript: string };
}
interface RecognitionEvent {
  readonly resultIndex: number;
  readonly results: ArrayLike<RecognitionResult>;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onspeechstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  stop(): void;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  const w = globalThis as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const canListen = () => recognitionCtor() !== null;
export const canSpeak = () => typeof speechSynthesis !== 'undefined';

export interface Listener {
  stop(): void;
}

/** Listens until stopped, restarting after silences. Calls onFinal for each finished utterance. */
export function listen(
  lang: 'en' | 'ar',
  handlers: {
    onFinal: (text: string) => void;
    onSpeechStart: () => void;
    onInterim?: (t: string) => void;
  },
): Listener | null {
  const Ctor = recognitionCtor();
  if (!Ctor) return null;
  let stopped = false;
  const rec = new Ctor();
  rec.lang = lang === 'ar' ? 'ar-JO' : 'en-US';
  rec.continuous = true;
  rec.interimResults = true;
  rec.onspeechstart = handlers.onSpeechStart;
  rec.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (!r) continue;
      const text = r[0].transcript.trim();
      if (r.isFinal && text) handlers.onFinal(text);
      else handlers.onInterim?.(text);
    }
  };
  rec.onend = () => {
    if (!stopped) rec.start();
  };
  rec.onerror = () => {};
  rec.start();
  return {
    stop: () => {
      stopped = true;
      rec.stop();
    },
  };
}

/** Speaks streamed text sentence by sentence, so Friday starts talking before the reply is done. */
export class Speaker {
  #buffer = '';
  readonly #lang: 'en' | 'ar';
  muted = false;

  constructor(lang: 'en' | 'ar') {
    this.#lang = lang;
  }

  push(text: string): void {
    this.#buffer += text;
    const match = /^(.*?[.!?؟،\n])\s+(.*)$/s.exec(this.#buffer);
    if (match?.[1]) {
      this.#say(match[1]);
      this.#buffer = match[2] ?? '';
    }
  }

  flush(): void {
    if (this.#buffer.trim()) this.#say(this.#buffer);
    this.#buffer = '';
  }

  stop(): void {
    this.#buffer = '';
    if (canSpeak()) speechSynthesis.cancel();
  }

  #say(text: string): void {
    if (this.muted || !canSpeak()) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = this.#lang === 'ar' ? 'ar-JO' : 'en-US';
    speechSynthesis.speak(u);
  }
}
