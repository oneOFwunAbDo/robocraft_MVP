import { describe, expect, it } from 'vitest';
import { MarkupFilter } from './markup-filter.js';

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
});
