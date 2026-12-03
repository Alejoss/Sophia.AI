import { describe, expect, it } from 'vitest';
import { neighbor, queueFor } from '../watchQueue';
import { getMediaType } from '../contentItem';

function video(id, title) {
  return { id, media_type: 'VIDEO', original_title: title, url: `https://youtu.be/${id}` };
}

describe('watchQueue', () => {
  const items = [
    { id: 1, media_type: 'TEXT', original_title: 'Nota', url: 'https://example.com/a' },
    video(2, 'Primero'),
    { id: 3, media_type: 'IMAGE', original_title: 'Foto' },
    video(4, 'Segundo'),
    video(5, 'Tercero'),
  ];

  it('keeps API order and leaves out other media types', () => {
    const queue = queueFor(items, 'VIDEO', true);
    expect(queue.map(getMediaType)).toEqual(['VIDEO', 'VIDEO', 'VIDEO']);
    expect(queue.map((item) => item.id)).toEqual([2, 4, 5]);
  });

  it('steps to the next and previous video and does not wrap', () => {
    const queue = queueFor(items, 'VIDEO', true);
    expect(neighbor(queue, 2, 1)?.id).toBe(4);
    expect(neighbor(queue, 4, -1)?.id).toBe(2);
    expect(neighbor(queue, 5, 1)).toBeNull();
    expect(neighbor(queue, 2, -1)).toBeNull();
  });
});
