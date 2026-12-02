/**
 * Split plain text into text runs and http(s) links.
 * Trailing sentence punctuation stays outside the link.
 */

const URL_PATTERN = /https?:\/\/[^\s<>"']+/gi;
const SIMPLE_TRAILING = new Set([',', '.', ';', ':', '!', '?', '"', "'", '\u201d', '\u2019', '\u00bb']);

function isHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function splitTrailingPunctuation(raw) {
  let url = raw;
  let trailing = '';

  while (url.length > 0) {
    const last = url[url.length - 1];
    if (SIMPLE_TRAILING.has(last)) {
      trailing = last + trailing;
      url = url.slice(0, -1);
      continue;
    }
    if (last === ')') {
      const opens = (url.match(/\(/g) || []).length;
      const closes = (url.match(/\)/g) || []).length;
      if (closes > opens) {
        trailing = `)${trailing}`;
        url = url.slice(0, -1);
        continue;
      }
    }
    break;
  }

  return { url, trailing };
}

export function splitTextWithLinks(text) {
  const source = String(text ?? '');
  if (!source) return [];

  const parts = [];
  const pattern = new RegExp(URL_PATTERN.source, 'gi');
  let lastIndex = 0;
  let match = pattern.exec(source);

  while (match) {
    const { url } = splitTrailingPunctuation(match[0]);
    if (isHttpUrl(url)) {
      if (match.index > lastIndex) {
        parts.push({ type: 'text', value: source.slice(lastIndex, match.index) });
      }
      parts.push({ type: 'link', value: url, href: url });
      lastIndex = match.index + url.length;
    }
    match = pattern.exec(source);
  }

  if (lastIndex < source.length) {
    parts.push({ type: 'text', value: source.slice(lastIndex) });
  }

  return parts;
}
