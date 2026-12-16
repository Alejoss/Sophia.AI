import { describe, expect, it } from 'vitest';
import { formatDurationMs } from '../formatDuration';

describe('formatDurationMs', () => {
  it('formats minutes and seconds', () => {
    expect(formatDurationMs(1_259_000)).toBe('20:59');
    expect(formatDurationMs(90_000)).toBe('1:30');
    expect(formatDurationMs(59_000)).toBe('0:59');
  });

  it('formats hours', () => {
    expect(formatDurationMs(3_903_000)).toBe('1:05:03');
  });

  it('rounds to the nearest second', () => {
    expect(formatDurationMs(1_259_600)).toBe('21:00');
  });

  it('hides a missing or invalid length', () => {
    expect(formatDurationMs(null)).toBeNull();
    expect(formatDurationMs(undefined)).toBeNull();
    expect(formatDurationMs('')).toBeNull();
    expect(formatDurationMs(-1)).toBeNull();
    expect(formatDurationMs('no')).toBeNull();
  });
});
