/**
 * URL utility functions for content details and navigation
 */

/**
 * Constants for content context types
 */
export const CONTEXT_TYPES = {
  LIBRARY: 'library',
  TOPIC: 'topic',
  PUBLICATION: 'publication',
  KNOWLEDGE_PATH: 'knowledge_path'
};

/**
 * Creates a properly formatted URL for content details with context parameters
 * 
 * @param {string} contentId - The ID of the content
 * @param {string} context - The context type (library, topic, publication, knowledge_path)
 * @param {string|number} contextId - The ID associated with the context
 * @returns {string} The formatted URL
 */
export const createContentDetailUrl = (contentId, context, contextId) => {
  if (!contentId) return '';
  
  let url = `/content/${contentId}/library`;
  
  // Only add query parameters if both context and contextId exist
  if (context && contextId) {
    url += `?context=${context}&id=${contextId}`;
  }
  
  return url;
};

/**
 * Accept only same-app paths so a `from` query cannot redirect off-site.
 */
export const safeInternalPath = (value) => {
  if (typeof value !== 'string') return null;
  const path = value.trim();
  if (!path.startsWith('/') || path.startsWith('//')) return null;
  if (path.includes('\\') || path.includes('://')) return null;
  if (/[\u0000-\u001F\u007F]/.test(path)) return null;
  return path;
};

/** Remember the page that opened a content detail, including across a new tab. */
export const withReturnPath = (url, from) => {
  const origin = safeInternalPath(from);
  if (!url || !origin) return url;
  const hashIndex = url.indexOf('#');
  const hash = hashIndex >= 0 ? url.slice(hashIndex) : '';
  const withoutHash = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const queryIndex = withoutHash.indexOf('?');
  const path = queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash;
  const params = new URLSearchParams(queryIndex >= 0 ? withoutHash.slice(queryIndex + 1) : '');
  params.set('from', origin);
  const qs = params.toString();
  return `${path}${qs ? `?${qs}` : ''}${hash}`;
};

export const returnPathFromLocation = (location) => {
  if (!location?.pathname) return '';
  return `${location.pathname}${location.search || ''}`;
};

export const isSameLibraryDetail = (path, contentId) => {
  const safe = safeInternalPath(path);
  if (!safe || contentId == null || contentId === '') return false;
  const pathname = safe.split('#')[0].split('?')[0];
  return pathname === `/content/${contentId}/library`;
};

export const TOPIC_TABS = {
  CONTENT: 'content',
  TIMELINE: 'timeline',
  COMMENTS: 'comments',
};

const VALID_TOPIC_TABS = new Set(Object.values(TOPIC_TABS));

export const normalizeTopicTab = (tab) => {
  if (tab && VALID_TOPIC_TABS.has(tab)) return tab;
  return TOPIC_TABS.CONTENT;
};

export const getTopicDetailPath = (topicId, tab = TOPIC_TABS.CONTENT) => {
  const normalized = normalizeTopicTab(tab);
  if (normalized === TOPIC_TABS.CONTENT) return `/content/topics/${topicId}`;
  return `/content/topics/${topicId}?tab=${normalized}`;
};

export const getTopicContentPath = (contentId, topicId, tab = TOPIC_TABS.CONTENT) => {
  const base = `/content/${contentId}/topic/${topicId}`;
  const normalized = normalizeTopicTab(tab);
  if (normalized === TOPIC_TABS.CONTENT) return base;
  return `${base}?tab=${normalized}`;
};