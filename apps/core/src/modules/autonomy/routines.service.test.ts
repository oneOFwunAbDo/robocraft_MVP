import { describe, expect, it } from 'vitest';
import { cronOf, describeCron } from './routines.service.js';

describe('routine schedules', () => {
  it('turns a time and weekdays into cron, and back into words', () => {
    expect(cronOf('08:30', [])).toBe('30 8 * * *');
    expect(cronOf('21:00', ['fri', 'mon', 'mon'])).toBe('0 21 * * 1,5');
    expect(describeCron(cronOf('08:30', []))).toBe('every day at 08:30');
    expect(describeCron(cronOf('7:05', ['mon', 'tue', 'wed', 'thu', 'fri']))).toBe(
      'weekdays at 07:05',
    );
    expect(describeCron(cronOf('18:00', ['sat']))).toBe('sat at 18:00');
  });
});
