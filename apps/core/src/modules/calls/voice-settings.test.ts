import { describe, expect, it } from 'vitest';
import { clampSpeed } from './voice-settings.service.js';

describe('voice speed', () => {
  it('rounds to 0.1 steps and stays in the natural range', () => {
    expect(clampSpeed(0.84)).toBe(0.8);
    expect(clampSpeed(0.9 - 0.1)).toBe(0.8);
    expect(clampSpeed(0.2)).toBe(0.7);
    expect(clampSpeed(5)).toBe(1.3);
    expect(clampSpeed(1)).toBe(1);
  });
});
