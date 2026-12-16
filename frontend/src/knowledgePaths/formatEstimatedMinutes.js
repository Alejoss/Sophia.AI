/**
 * Author estimate of node or path completion time.
 * `minutes` is a whole number of minutes. Blank or invalid stays hidden.
 */
export function formatEstimatedMinutes(value, t) {
  if (value === null || value === undefined || value === '') return null;
  const minutes = Number(value);
  if (!Number.isInteger(minutes) || minutes < 1) return null;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours > 0 && rest > 0) {
    return t('common.estimatedHoursMinutes', { hours, minutes: rest });
  }
  if (hours > 0) {
    return t('common.estimatedHours', { count: hours });
  }
  return t('common.estimatedMinutesValue', { count: minutes });
}

export function suggestedMinutesFromContent(contentProfile) {
  const raw = contentProfile?.content?.duration_ms ?? contentProfile?.duration_ms;
  if (raw === null || raw === undefined || raw === '') return null;
  const ms = Number(raw);
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return Math.max(1, Math.round(ms / 60000));
}

export function estimatedMinutesPayload(value) {
  if (value === null || value === undefined || value === '') return null;
  return Number(value);
}
