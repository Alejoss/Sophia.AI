import { describe, expect, it } from 'vitest';
import { splitTextWithLinks } from '../linkifyText';

describe('splitTextWithLinks', () => {
  it('returns the original text when there is no URL', () => {
    expect(splitTextWithLinks('Hal escribió en 1993.')).toEqual([
      { type: 'text', value: 'Hal escribió en 1993.' },
    ]);
  });

  it('turns a bare https URL into a link and leaves the surrounding text', () => {
    const parts = splitTextWithLinks(
      'La versión en inglés está aquí:\n\nhttps://nakamotoinstitute.org/library/protecting-privacy-with-electronic-cash/\n\nTambién escribió mucho.',
    );

    expect(parts).toEqual([
      { type: 'text', value: 'La versión en inglés está aquí:\n\n' },
      {
        type: 'link',
        value: 'https://nakamotoinstitute.org/library/protecting-privacy-with-electronic-cash/',
        href: 'https://nakamotoinstitute.org/library/protecting-privacy-with-electronic-cash/',
      },
      { type: 'text', value: '\n\nTambién escribió mucho.' },
    ]);
  });

  it('keeps sentence punctuation outside the link', () => {
    const parts = splitTextWithLinks('Léelo en https://example.com/article.');
    expect(parts).toEqual([
      { type: 'text', value: 'Léelo en ' },
      { type: 'link', value: 'https://example.com/article', href: 'https://example.com/article' },
      { type: 'text', value: '.' },
    ]);
  });

  it('keeps a balanced parenthesis that belongs to the URL', () => {
    const url = 'https://en.wikipedia.org/wiki/Bitcoin_(protocol)';
    const parts = splitTextWithLinks(`Ver ${url}.`);
    expect(parts[1]).toEqual({ type: 'link', value: url, href: url });
    expect(parts[2]).toEqual({ type: 'text', value: '.' });
  });

  it('does not include a wrapping parenthesis in the link', () => {
    const parts = splitTextWithLinks('(https://example.com/path)');
    expect(parts).toEqual([
      { type: 'text', value: '(' },
      { type: 'link', value: 'https://example.com/path', href: 'https://example.com/path' },
      { type: 'text', value: ')' },
    ]);
  });

  it('links every http and https URL and ignores other schemes', () => {
    const parts = splitTextWithLinks(
      'http://example.com/a y https://example.com/b y javascript:alert(1)',
    );
    expect(parts.filter((part) => part.type === 'link').map((part) => part.href)).toEqual([
      'http://example.com/a',
      'https://example.com/b',
    ]);
    expect(parts.map((part) => part.value).join('')).toBe(
      'http://example.com/a y https://example.com/b y javascript:alert(1)',
    );
  });

  it('returns an empty list for empty text', () => {
    expect(splitTextWithLinks('')).toEqual([]);
    expect(splitTextWithLinks(null)).toEqual([]);
  });
});
