import { describe, expect, it } from 'vitest';
import { type TaskInfo } from '../../platform/agent-extensions.js';
import { canChangeRules } from './policy.service.js';

const task = (over: Partial<TaskInfo>): TaskInfo => ({
  taskId: 't',
  tenantId: 'x',
  memberId: 'm',
  origin: 'chat',
  profile: 'chat',
  callSessionId: null,
  ...over,
});

describe('who may ask Friday to change its rules', () => {
  it('the owner in chat or on a call', () => {
    expect(canChangeRules(task({}))).toBe(true);
    expect(canChangeRules(task({ origin: 'voice', profile: 'voice' }))).toBe(true);
  });

  it('never a scheduled, triggered or deferred run, nor a task with no member', () => {
    for (const origin of ['schedule', 'trigger', 'deferred'] as const)
      expect(canChangeRules(task({ origin, profile: 'background' }))).toBe(false);
    expect(canChangeRules(task({ memberId: null }))).toBe(false);
  });
});
