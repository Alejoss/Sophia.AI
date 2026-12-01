import { describe, expect, it } from 'vitest';
import { resolveMediaUrl } from '../fileUtils';

describe('resolveMediaUrl', () => {
  it('repairs a storage URL that is missing the scheme colon', () => {
    expect(resolveMediaUrl(
      'https//academiablockchain.s3.us-west-2.amazonaws.com/course_covers/portada.jpg',
    )).toBe(
      'https://academiablockchain.s3.us-west-2.amazonaws.com/course_covers/portada.jpg',
    );
    expect(resolveMediaUrl('http//localhost:8000/media/course_covers/portada.jpg')).toBe(
      'http://localhost:8000/media/course_covers/portada.jpg',
    );
  });

  it('keeps a normal absolute URL', () => {
    const url = 'https://academiablockchain.s3.us-west-2.amazonaws.com/course_covers/portada.jpg';
    expect(resolveMediaUrl(url)).toBe(url);
  });
});
