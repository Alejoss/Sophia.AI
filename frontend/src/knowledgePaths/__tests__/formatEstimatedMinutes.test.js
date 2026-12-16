import { describe, it, expect } from 'vitest';
import {
  estimatedMinutesPayload,
  formatEstimatedMinutes,
  suggestedMinutesFromContent,
} from '../formatEstimatedMinutes';

const t = (key, vars = {}) => {
  if (key === 'common.estimatedHoursMinutes') return `${vars.hours} h ${vars.minutes} min`;
  if (key === 'common.estimatedHours') return `${vars.count} h`;
  if (key === 'common.estimatedMinutesValue') return `${vars.count} min`;
  return key;
};

describe('formatEstimatedMinutes', () => {
  it('formats minutes and hours', () => {
    expect(formatEstimatedMinutes(45, t)).toBe('45 min');
    expect(formatEstimatedMinutes(60, t)).toBe('1 h');
    expect(formatEstimatedMinutes(135, t)).toBe('2 h 15 min');
  });

  it('hides blank or invalid values', () => {
    expect(formatEstimatedMinutes(null, t)).toBeNull();
    expect(formatEstimatedMinutes(0, t)).toBeNull();
    expect(formatEstimatedMinutes('nope', t)).toBeNull();
  });

  it('suggests whole minutes from playback duration', () => {
    expect(suggestedMinutesFromContent({ content: { duration_ms: 1_259_000 } })).toBe(21);
    expect(suggestedMinutesFromContent({ content: { duration_ms: null } })).toBeNull();
  });

  it('sends null when the author leaves the estimate blank', () => {
    expect(estimatedMinutesPayload('')).toBeNull();
    expect(estimatedMinutesPayload('30')).toBe(30);
  });
});
