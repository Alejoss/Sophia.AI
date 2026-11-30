export function optionalContentsFromApi(list) {
  if (!Array.isArray(list)) {
    return null;
  }
  return list.map((item) => ({
    clientKey: `saved-${item.id}`,
    id: item.id,
    kind: item.kind,
    title: item.title || '',
    url: item.url || '',
    content_id: item.content_id || null,
    content_profile_id: null,
  }));
}

export function optionalContentsToApi(items) {
  return items.map((item) => {
    const payload = {
      kind: item.kind,
      title: item.title,
    };
    if (item.id) {
      payload.id = item.id;
    }
    if (item.kind === 'external') {
      payload.url = item.url;
    } else if (item.content_profile_id) {
      payload.content_profile_id = item.content_profile_id;
    } else {
      payload.content_id = item.content_id;
    }
    return payload;
  });
}

export function isWebsiteUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
