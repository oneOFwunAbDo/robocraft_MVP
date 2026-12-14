import { llm } from '@livekit/agents';
import { describe, expect, it } from 'vitest';
import { lastUserText } from './brain-llm.js';
import { TextQueue, TurnQueues } from './queue.js';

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

describe('TurnQueues', () => {
  it('keeps a turn that finished before anyone read it (the greeting race)', async () => {
    const turns = new TurnQueues();
    turns.push('greeting', 'Hi ');
    turns.push('greeting', 'Omar.');
    turns.finish('greeting');
    let all = '';
    for await (const t of turns.take('greeting')) all += t;
    expect(all).toBe('Hi Omar.');
    expect(turns.size).toBe(0);
  });

  it('forgets a turn once it is both taken and finished', () => {
    const turns = new TurnQueues();
    turns.take('t1');
    turns.push('t1', 'x');
    expect(turns.size).toBe(1);
    turns.finish('t1');
    expect(turns.size).toBe(0);
  });
});
