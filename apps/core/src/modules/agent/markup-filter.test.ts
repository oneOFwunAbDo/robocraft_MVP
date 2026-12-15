import { describe, expect, it } from 'vitest';
import { MarkupFilter, SPEECH_TAGS, stripSpeechMarkup } from './markup-filter.js';

const run = (chunks: string[]) => {
  const f = new MarkupFilter();
  return chunks.map((c) => f.push(c)).join('') + f.end();
};

describe('MarkupFilter', () => {
  it('drops internal blocks and the blank space before the reply', () => {
    expect(run(['<reasoning_effort>5</reasoning_effort>\n\n\nSorry about that.'])).toBe(
      'Sorry about that.',
    );
  });

  it('handles tags split across chunks', () => {
    expect(run(['<reas', 'oning_effort>', '5</reasoning_eff', 'ort>\n', 'Hi there'])).toBe(
      'Hi there',
    );
    expect(run(['Fine', ' <b>', 'thanks</', 'b>'])).toBe('Fine thanks');
  });

  it('keeps text that only looks like the start of a tag', () => {
    expect(run(['Prices < 5 dinars', ' and 3 <4'])).toBe('Prices < 5 dinars and 3 <4');
    expect(run(['a <', '- arrow'])).toBe('a <- arrow');
  });

  it('passes voice markers through when asked, and strips them for the transcript', () => {
    const f = new MarkupFilter(SPEECH_TAGS);
    const spoken =
      f.push('<expr type="expression" label="slow, teasing"/> Heyy... <expr type="break" ') +
      f.push('label="400ms"/> there you are. <expr type="sound" label="laugh"/>') +
      f.end();
    expect(spoken).toBe(
      '<expr type="expression" label="slow, teasing"/> Heyy... <expr type="break" label="400ms"/> there you are. <expr type="sound" label="laugh"/>',
    );
    expect(stripSpeechMarkup(spoken)).toBe('Heyy... there you are.');
    expect(run(['<expr type="sound" label="laugh"/>Hi'])).toBe('Hi');
  });
});
