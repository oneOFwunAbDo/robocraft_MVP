import { llm } from '@livekit/agents';
import { describe, expect, it } from 'vitest';
import { lastUserText } from './brain-llm.js';
import { TextQueue } from './queue.js';

describe('TextQueue', () => {
  it('delivers pushed text in order, before and after the reader starts, until ended', async () => {
    const q = new TextQueue();
    q.push('Hi ');
    const read = (async () => {
      let all = '';
      for await (const t of q) all += t;
      return all;
    })();
    q.push('there');
    await Promise.resolve();
    q.push('.');
    q.end();
    q.push(' ignored');
    await expect(read).resolves.toBe('Hi there.');
  });
});

describe('lastUserText', () => {
  it('takes the newest thing the person said', () => {
    const ctx = llm.ChatContext.empty();
    ctx.addMessage({ role: 'user', content: 'first' });
    ctx.addMessage({ role: 'assistant', content: 'reply' });
    ctx.addMessage({ role: 'user', content: ' order more boxes ' });
    ctx.addMessage({ role: 'assistant', content: 'on it' });
    expect(lastUserText(ctx)).toBe('order more boxes');
    expect(lastUserText(llm.ChatContext.empty())).toBe('');
  });
});
