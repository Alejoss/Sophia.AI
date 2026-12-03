import { getContentId, isQueueItem } from './contentItem';

export function indexOfContent(items, contentId) {
  return items.findIndex((item) => String(getContentId(item)) === String(contentId));
}

export function queueFor(items, mediaType, isAuthenticated) {
  return items.filter((item) => isQueueItem(item, mediaType, isAuthenticated));
}

export function withCurrent(queue, current) {
  if (!current) return queue;
  const id = getContentId(current);
  if (queue.some((item) => String(getContentId(item)) === String(id))) return queue;
  return [current, ...queue];
}

/** Next or previous queue item. Does not wrap. */
export function neighbor(queue, contentId, direction) {
  const index = indexOfContent(queue, contentId);
  if (index < 0) return null;
  const nextIndex = index + direction;
  if (nextIndex < 0 || nextIndex >= queue.length) return null;
  return queue[nextIndex];
}
