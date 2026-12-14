import { describe, expect, it } from 'vitest';
import { fold, search } from './search.js';

const memories = [
  { text: 'Ahmad Saleh is the flour supplier; WhatsApp +962791234567' },
  { text: 'Prefers summaries in Arabic, short' },
  { text: 'أبو صالح يورد الطحين' },
];

describe('memory search', () => {
  it('finds by any shared word, best first', () => {
    expect(search('ahmad whatsapp', memories)[0]).toBe(memories[0]);
    expect(search('flour', memories)).toEqual([memories[0]]);
    expect(search('nothing here', memories)).toEqual([]);
  });

  it('matches Arabic spelling variants', () => {
    expect(fold('أبو')).toBe('ابو');
    expect(search('ابو صالح', memories)).toEqual([memories[2]]);
  });
});
