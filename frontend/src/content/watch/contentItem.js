import { resolveMediaUrl } from '../../utils/fileUtils';
import { formatDurationMs } from '../formatDuration';

const YOUTUBE_HOSTS = new Set(['youtube.com', 'youtu.be', 'music.youtube.com']);

/**
 * Collection and library rows wrap a profile around `content`.
 * Topic rows are the content object plus `selected_profile`.
 */
export function asContent(item) {
  if (!item || typeof item !== 'object') {
    return { profile: null, content: null };
  }
  if (item.content && typeof item.content === 'object' && (item.content.media_type || item.content.id)) {
    return { profile: item, content: item.content };
  }
  return { profile: item.selected_profile || null, content: item };
}

export function getContentId(item) {
  return asContent(item).content?.id ?? null;
}

export function getMediaType(item) {
  return String(asContent(item).content?.media_type || '').toUpperCase();
}

export function getDurationMs(item) {
  const value = asContent(item).content?.duration_ms;
  if (value === null || value === undefined || value === '') return null;
  return value;
}

export function getDurationLabel(item) {
  return formatDurationMs(getDurationMs(item));
}

export function getTitle(item) {
  const { profile, content } = asContent(item);
  return profile?.title || content?.original_title || '';
}

export function getAuthor(item) {
  const { profile, content } = asContent(item);
  return profile?.author || content?.original_author || '';
}

export function getExternalUrl(item) {
  const url = asContent(item).content?.url;
  if (!url || !String(url).trim()) return null;
  return String(url).trim();
}

export function getFileDetails(item) {
  return asContent(item).content?.file_details || null;
}

export function getStoredFileUrl(item) {
  const fileDetails = getFileDetails(item);
  if (!fileDetails) return null;
  return fileDetails.url || fileDetails.file || null;
}

export function hasStoredFile(item) {
  const { content } = asContent(item);
  if (content?.has_file_available) return true;
  const fileDetails = getFileDetails(item);
  if (!fileDetails) return false;
  if (fileDetails.file || fileDetails.url) return true;
  const size = Number(fileDetails.file_size);
  return Number.isFinite(size) && size > 0;
}

export function getThumbnail(item) {
  const { profile, content } = asContent(item);
  return (
    profile?.thumbnail_preview
    || profile?.thumbnail
    || content?.file_details?.og_image
    || null
  );
}

export function getImageSrc(item) {
  const custom = getThumbnail(item);
  if (custom) return resolveMediaUrl(custom) || custom;
  const fileUrl = getStoredFileUrl(item);
  if (fileUrl) return resolveMediaUrl(fileUrl);
  return null;
}

export function isYoutubeUrl(url) {
  if (!url) return false;
  try {
    const hostname = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
    if (YOUTUBE_HOSTS.has(hostname)) return true;
    return hostname.endsWith('.youtube.com');
  } catch {
    return false;
  }
}

/**
 * What a card click should do. Detail navigation is never the result.
 */
export function resolveCardAction(item, isAuthenticated) {
  const mediaType = getMediaType(item);
  const external = getExternalUrl(item);
  const fileUrl = isAuthenticated ? resolveMediaUrl(getStoredFileUrl(item)) : null;

  if (mediaType === 'VIDEO') {
    if (fileUrl) return { type: 'watch', mediaType, source: { kind: 'file', src: fileUrl } };
    if (external && isYoutubeUrl(external)) {
      return { type: 'watch', mediaType, source: { kind: 'youtube', src: external } };
    }
    if (external) return { type: 'external', url: resolveMediaUrl(external) };
    if (!isAuthenticated && hasStoredFile(item)) return { type: 'signin', mediaType };
    return { type: 'unavailable', mediaType };
  }

  if (mediaType === 'AUDIO') {
    if (fileUrl) return { type: 'watch', mediaType, source: { kind: 'audio', src: fileUrl } };
    if (external) return { type: 'external', url: resolveMediaUrl(external) };
    if (!isAuthenticated && hasStoredFile(item)) return { type: 'signin', mediaType };
    return { type: 'unavailable', mediaType };
  }

  if (mediaType === 'IMAGE') {
    const src = getImageSrc(item);
    if (src) return { type: 'image', src };
    if (!isAuthenticated && hasStoredFile(item)) return { type: 'signin', mediaType };
    return { type: 'unavailable', mediaType };
  }

  const openUrl = external ? resolveMediaUrl(external) : fileUrl;
  if (openUrl) return { type: 'external', url: openUrl };
  if (!isAuthenticated && hasStoredFile(item)) return { type: 'signin', mediaType: mediaType || 'TEXT' };
  return { type: 'unavailable', mediaType: mediaType || 'TEXT' };
}

export function isQueueItem(item, mediaType, isAuthenticated) {
  if (getMediaType(item) !== mediaType) return false;
  const action = resolveCardAction(item, isAuthenticated);
  if (mediaType === 'IMAGE') return action.type === 'image';
  return action.type === 'watch' || action.type === 'signin';
}
