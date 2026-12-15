/** Blocks a model sometimes writes for itself; their content is never for the person. */
const HIDDEN = new Set([
  'reasoning_effort',
  'reasoning',
  'thinking',
  'scratchpad',
  'function_calls',
  'invoke',
]);
const TAG = /^<(\/?)([a-z_][\w-]*)(?:\s[^<>]*)?\/?>$/i;
/** Longer than this without a closing ">" means it's a plain "<", not a tag. */
const MAX_TAG = 160;

/** The voice markers LiveKit turns into the active TTS's own markup (and strips from captions). */
export const SPEECH_TAGS: ReadonlySet<string> = new Set(['expr']);

/** The words only: what was said, without voice markers, for the saved conversation. */
export function stripSpeechMarkup(text: string): string {
  return text
    .replace(/<\/?expr\b[^<>]*>/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +([,.!?…])/g, '$1')
    .trim();
}

/**
 * Cleans Friday's reply as it streams: drops markup tags (and the content of internal blocks) so
 * nothing like "<reasoning_effort>5</reasoning_effort>" is ever spoken or stored, and drops the
 * blank space a reply sometimes starts with. Tags may arrive split across chunks.
 */
export class MarkupFilter {
  constructor(private readonly keep: ReadonlySet<string> = new Set()) {}

  #pending = '';
  #hidden: string | null = null;
  #started = false;

  push(chunk: string): string {
    let out = '';
    for (const ch of chunk) {
      if (this.#pending) {
        this.#pending += ch;
        if (ch === '>') out += this.#closeTag();
        else if (ch === '<' || this.#pending.length > MAX_TAG) {
          const text = this.#pending.slice(0, -1);
          this.#pending = ch === '<' ? '<' : '';
          out += this.#emit(ch === '<' ? text : text + ch);
        }
      } else if (ch === '<') this.#pending = '<';
      else out += this.#emit(ch);
    }
    return out;
  }

  /** Whatever was held back as a possible tag turned out to be text. */
  end(): string {
    const rest = this.#pending;
    this.#pending = '';
    return this.#emit(rest);
  }

  #closeTag(): string {
    const tag = this.#pending;
    this.#pending = '';
    const m = TAG.exec(tag);
    if (!m) return this.#emit(tag);
    const [, closing, name = ''] = m;
    const lower = name.toLowerCase();
    if (this.keep.has(lower)) return this.#emit(tag);
    if (!closing && HIDDEN.has(lower) && !tag.endsWith('/>')) this.#hidden = lower;
    else if (closing && this.#hidden === lower) this.#hidden = null;
    return '';
  }

  #emit(text: string): string {
    if (this.#hidden || !text) return '';
    if (!this.#started) {
      text = text.replace(/^\s+/, '');
      if (!text) return '';
      this.#started = true;
    }
    return text;
  }
}
