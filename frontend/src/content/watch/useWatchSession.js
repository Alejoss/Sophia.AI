import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import { getContentId, getMediaType, resolveCardAction } from './contentItem';
import { indexOfContent, queueFor, withCurrent } from './watchQueue';

const MAX_PAGES = 40;
const WATCH_PARAM = 'watch';
const LOCATE_TYPES = ['VIDEO', 'AUDIO', 'IMAGE', 'TEXT'];

/**
 * Inline playback for a paged list.
 *
 * `fetchPage(page, mediaType)` returns `{ items, totalPages }` in API order.
 * `locate: 'by-type'` walks VIDEO, AUDIO, IMAGE, then TEXT when restoring
 * `?watch=` (topic lists are separate endpoints). `locate: 'mixed'` asks for
 * one combined list (collection and library).
 */
export function useWatchSession({ fetchPage, locate = 'mixed' }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const auth = useContext(AuthContext);
  const isAuthenticated = Boolean(auth?.isAuthenticated);
  const [current, setCurrent] = useState(null);
  const [pages, setPages] = useState([]);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);

  const pagesRef = useRef([]);
  const totalPagesRef = useRef(1);
  const genRef = useRef(0);
  const loadedKeyRef = useRef('');
  const loadingMoreRef = useRef(false);
  const fetchPageRef = useRef(fetchPage);
  const seenFetchPage = useRef(fetchPage);
  fetchPageRef.current = fetchPage;

  const replacePages = useCallback((next, total) => {
    pagesRef.current = next;
    setPages(next);
    if (total != null) {
      totalPagesRef.current = total;
      setTotalPages(total);
    }
  }, []);

  const watchId = searchParams.get(WATCH_PARAM);

  const writeWatchParam = useCallback((id, replace) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (id) next.set(WATCH_PARAM, String(id));
      else next.delete(WATCH_PARAM);
      return next;
    }, { replace });
  }, [setSearchParams]);

  const open = useCallback((item) => {
    const action = resolveCardAction(item, isAuthenticated);
    if (action.type === 'external' && action.url) {
      window.open(action.url, '_blank', 'noopener,noreferrer');
      return;
    }
    const id = getContentId(item);
    if (id == null) return;
    const replace = Boolean(searchParams.get(WATCH_PARAM));
    setCurrent(item);
    writeWatchParam(id, replace);
  }, [isAuthenticated, searchParams, writeWatchParam]);

  const close = useCallback(() => {
    setCurrent(null);
    writeWatchParam(null, true);
  }, [writeWatchParam]);

  useEffect(() => {
    if (seenFetchPage.current === fetchPage) return undefined;
    seenFetchPage.current = fetchPage;
    loadedKeyRef.current = '';
    replacePages([], 1);
    setCurrent(null);
    writeWatchParam(null, true);
    return undefined;
  }, [fetchPage, replacePages, writeWatchParam]);

  useEffect(() => {
    if (!watchId && current) setCurrent(null);
  }, [watchId, current]);

  useEffect(() => {
    if (!watchId || current) return undefined;
    let cancelled = false;

    const findItem = async () => {
      const types = locate === 'by-type' ? LOCATE_TYPES : [null];
      for (const mediaType of types) {
        let total = 1;
        for (let page = 1; page <= total && page <= MAX_PAGES; page += 1) {
          const result = await fetchPageRef.current(page, mediaType);
          if (cancelled) return;
          total = Number(result?.totalPages) || 1;
          const hit = (result?.items || []).find((item) => String(getContentId(item)) === watchId);
          if (hit) {
            setCurrent(hit);
            return;
          }
        }
      }
    };

    findItem().catch(() => {
      if (!cancelled) setError(true);
    });

    return () => {
      cancelled = true;
    };
  }, [watchId, current, locate, fetchPage]);

  useEffect(() => {
    if (!current) return undefined;
    const id = String(getContentId(current));
    const mediaType = getMediaType(current);
    const cacheKey = `${locate}:${mediaType}`;
    const alreadyLoaded = loadedKeyRef.current === cacheKey
      && pagesRef.current.flat().some((item) => String(getContentId(item)) === id);
    if (alreadyLoaded) return undefined;

    const gen = genRef.current + 1;
    genRef.current = gen;
    let cancelled = false;
    setLoading(true);
    setError(null);
    replacePages([], 1);
    loadedKeyRef.current = '';

    const load = async () => {
      const acc = [];
      let total = 1;
      for (let page = 1; page <= total && page <= MAX_PAGES; page += 1) {
        const result = await fetchPageRef.current(page, mediaType);
        if (cancelled || gen !== genRef.current) return;
        acc.push(result?.items || []);
        total = Number(result?.totalPages) || 1;
        replacePages(acc.slice(), total);
        const found = (result?.items || []).some((item) => String(getContentId(item)) === id);
        if (!found) continue;
        if (page < total) {
          const extra = await fetchPageRef.current(page + 1, mediaType);
          if (cancelled || gen !== genRef.current) return;
          acc.push(extra?.items || []);
          total = Number(extra?.totalPages) || total;
          replacePages(acc.slice(), total);
        }
        loadedKeyRef.current = cacheKey;
        return;
      }
      loadedKeyRef.current = cacheKey;
    };

    load()
      .catch(() => {
        if (!cancelled && gen === genRef.current) setError(true);
      })
      .finally(() => {
        if (!cancelled && gen === genRef.current) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [current, fetchPage, locate, replacePages]);

  const loadMore = useCallback(async () => {
    if (!current || loading || loadingMoreRef.current) return;
    if (pagesRef.current.length >= totalPagesRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const result = await fetchPageRef.current(pagesRef.current.length + 1, getMediaType(current));
      const nextPages = pagesRef.current.concat([result?.items || []]);
      replacePages(nextPages, Number(result?.totalPages) || totalPagesRef.current);
    } catch {
      setError(true);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [current, loading, replacePages]);

  const mediaType = current ? getMediaType(current) : null;
  const queue = useMemo(() => {
    const flat = pages.flat();
    const filtered = mediaType ? queueFor(flat, mediaType, isAuthenticated) : [];
    return withCurrent(filtered, current);
  }, [pages, mediaType, isAuthenticated, current]);

  const hasMore = pages.length > 0 && pages.length < totalPages;

  useEffect(() => {
    if (!current || loading || loadingMore || error || !hasMore) return undefined;
    const filtered = queueFor(pages.flat(), getMediaType(current), isAuthenticated);
    const index = indexOfContent(filtered, getContentId(current));
    if (index >= 0 && index === filtered.length - 1) loadMore();
    return undefined;
  }, [current, pages, hasMore, loading, loadingMore, error, isAuthenticated, loadMore]);

  return {
    current,
    queue,
    hasMore,
    loading,
    loadingMore,
    error,
    open,
    close,
    select: open,
    loadMore,
  };
}
