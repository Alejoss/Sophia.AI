import { describe, expect, it } from 'vitest';
import { getContentId, getDurationLabel, resolveCardAction } from '../contentItem';

function profile(content, extra = {}) {
  return {
    id: content.id + 50,
    title: extra.title || content.original_title,
    author: 'Ada',
    user: 9,
    thumbnail: extra.thumbnail || null,
    content,
  };
}

describe('getDurationLabel', () => {
  it('reads milliseconds from a library profile and from a topic row', () => {
    const libraryRow = profile({
      id: 4,
      media_type: 'VIDEO',
      original_title: 'Tema',
      duration_ms: 1_259_000,
    });
    const topicRow = {
      id: 4,
      media_type: 'VIDEO',
      original_title: 'Tema',
      duration_ms: 90_000,
      selected_profile: { title: 'Tema' },
    };
    expect(getDurationLabel(libraryRow)).toBe('20:59');
    expect(getDurationLabel(topicRow)).toBe('1:30');
    expect(getDurationLabel(profile({ id: 5, media_type: 'VIDEO', original_title: 'Sin tiempo' }))).toBeNull();
  });
});

describe('resolveCardAction', () => {
  it('reads the content id from a library profile and from a topic row', () => {
    const topicRow = {
      id: 4,
      media_type: 'VIDEO',
      original_title: 'Tema',
      url: 'https://youtu.be/abcdefghijk',
      selected_profile: { title: 'Tema', author: 'Ada' },
    };
    const libraryRow = profile({
      id: 4,
      media_type: 'VIDEO',
      original_title: 'Tema',
      url: 'https://youtu.be/abcdefghijk',
    });
    expect(getContentId(topicRow)).toBe(4);
    expect(getContentId(libraryRow)).toBe(4);
  });

  it('plays a hosted file before a YouTube link', () => {
    const item = profile({
      id: 1,
      media_type: 'VIDEO',
      original_title: 'Archivo',
      url: 'https://www.youtube.com/watch?v=abcdefghijk',
      file_details: { file: '/media/video.mp4', url: '/media/video.mp4', file_size: 10 },
    });
    const action = resolveCardAction(item, true);
    expect(action.type).toBe('watch');
    expect(action.source.kind).toBe('file');
    expect(action.source.src).toContain('/media/video.mp4');
  });

  it('plays a YouTube link inside the page', () => {
    const item = profile({
      id: 2,
      media_type: 'VIDEO',
      original_title: 'YouTube',
      url: 'https://youtu.be/abcdefghijk',
    });
    const action = resolveCardAction(item, false);
    expect(action).toMatchObject({
      type: 'watch',
      source: { kind: 'youtube', src: 'https://youtu.be/abcdefghijk' },
    });
  });

  it('sends other video links to a new tab', () => {
    const item = profile({
      id: 3,
      media_type: 'VIDEO',
      original_title: 'Vimeo',
      url: 'https://vimeo.com/123',
    });
    expect(resolveCardAction(item, true)).toMatchObject({
      type: 'external',
      url: 'https://vimeo.com/123',
    });
  });

  it('asks a guest to sign in for a hosted video', () => {
    const item = profile({
      id: 5,
      media_type: 'VIDEO',
      original_title: 'Privado',
      url: null,
      file_details: { file: null, url: null, file_size: 2048 },
    });
    expect(resolveCardAction(item, false).type).toBe('signin');
  });

  it('opens text on its own URL', () => {
    const item = profile({
      id: 6,
      media_type: 'TEXT',
      original_title: 'Artículo',
      url: 'https://example.com/post',
    });
    expect(resolveCardAction(item, true)).toMatchObject({
      type: 'external',
      url: 'https://example.com/post',
    });
  });
});
