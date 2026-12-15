import { describe, expect, it } from 'vitest';
import { continues, supersede } from './agent-runtime.service.js';

describe('a sentence that arrives in pieces', () => {
  it('counts only the whole sentence', () => {
    const transcript = [
      { role: 'assistant', text: 'What can I do?' },
      { role: 'user', text: 'Well, thank you. So' },
    ] as const;
    const next = 'Well, thank you. So from now on, I want you';
    expect(continues('Well, thank you. So', next)).toBe(true);
    expect(supersede(transcript, next)).toEqual([transcript[0]]);
  });

  it('keeps a turn that was answered, or that says something else', () => {
    const answered = [
      { role: 'user', text: 'Hello?' },
      { role: 'assistant', text: 'Hi!' },
    ] as const;
    expect(supersede(answered, 'Hello? Are you there?')).toHaveLength(2);
    const other = [{ role: 'user', text: 'Order more boxes' }] as const;
    expect(supersede(other, 'Okay.')).toHaveLength(1);
    expect(continues('', 'anything')).toBe(false);
  });
});
