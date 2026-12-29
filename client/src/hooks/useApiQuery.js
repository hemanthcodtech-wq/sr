import { useState, useEffect, useCallback, useRef } from 'react';
import {
  buildQueryKey,
  getCachedQuery,
  setCachedQuery,
  fetchWithDedup,
  API_CACHE_INVALIDATE_EVENT,
} from '../utils/apiCache';

/**
 * High-performance SWR data retrieval hook with:
 * - Instant synchronous cache hydration (zero flash on back-navigation)
 * - In-flight request deduplication across mounted components
 * - Automatic background refresh when stale
 * - Automatic cache invalidation listeners & AbortController protection
 */
export const useApiQuery = (
  url,
  {
    params = null,
    enabled = true,
    staleTime = 45000,
    keepPreviousData = true,
    initialData = null,
    select = null,
  } = {}
) => {
  const queryKey = enabled && url ? buildQueryKey(url, params) : '';
  const cachedOnInit = queryKey ? getCachedQuery(queryKey) : null;

  const selectRef = useRef(select);
  selectRef.current = select;

  const transform = (raw) => {
    if (raw === null || raw === undefined) return initialData;
    return selectRef.current ? selectRef.current(raw) : raw;
  };

  const [data, setData] = useState(() =>
    cachedOnInit ? transform(cachedOnInit.data) : initialData
  );
  const [loading, setLoading] = useState(() => Boolean(queryKey && !cachedOnInit));
  const [isFetching, setIsFetching] = useState(false);
  const [error, setError] = useState(null);

  const activeKeyRef = useRef(queryKey);
  activeKeyRef.current = queryKey;

  const executeFetch = useCallback(
    async ({ force = false, signal = null } = {}) => {
      const targetKey = activeKeyRef.current;
      if (!targetKey) {
        setLoading(false);
        return null;
      }

      const cached = getCachedQuery(targetKey);
      const isFresh = cached && Date.now() - cached.updatedAt < staleTime;

      if (cached) {
        setData(transform(cached.data));
        setLoading(false);
        if (!force && isFresh) {
          return cached.data;
        }
      } else if (!keepPreviousData) {
        setData(initialData);
        setLoading(true);
      } else {
        setLoading((prev) => (data === initialData ? true : prev));
      }

      setIsFetching(true);
      setError(null);

      try {
        // Only pass signal if forcing dedicated un-deduped call; otherwise dedup shares fast response
        const raw = await fetchWithDedup(targetKey, signal && !force ? undefined : {});
        if (activeKeyRef.current !== targetKey || signal?.aborted) {
          return raw;
        }
        setData(transform(raw));
        return raw;
      } catch (err) {
        if (signal?.aborted || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return null;
        }
        if (activeKeyRef.current === targetKey) {
          setError(err);
        }
        return null;
      } finally {
        if (activeKeyRef.current === targetKey) {
          setLoading(false);
          setIsFetching(false);
        }
      }
    },
    [staleTime, keepPreviousData]
  );

  useEffect(() => {
    if (!queryKey) {
      setLoading(false);
      return;
    }

    const cached = getCachedQuery(queryKey);
    if (cached) {
      setData(transform(cached.data));
      setLoading(false);
      if (Date.now() - cached.updatedAt < staleTime) {
        return;
      }
    } else if (!keepPreviousData) {
      setData(initialData);
      setLoading(true);
    }

    const controller = new AbortController();
    executeFetch({ force: false, signal: controller.signal });

    return () => {
      controller.abort();
    };
  }, [queryKey, staleTime, keepPreviousData, executeFetch]);

  // Listen for targeted global cache invalidations
  useEffect(() => {
    if (!queryKey) return;
    const onInvalidate = (evt) => {
      const prefix = evt?.detail?.prefix || '';
      if (!prefix || queryKey.startsWith(prefix)) {
        executeFetch({ force: true });
      }
    };
    window.addEventListener(API_CACHE_INVALIDATE_EVENT, onInvalidate);
    return () => window.removeEventListener(API_CACHE_INVALIDATE_EVENT, onInvalidate);
  }, [queryKey, executeFetch]);

  const refetch = useCallback(() => executeFetch({ force: true }), [executeFetch]);

  const mutate = useCallback(
    (updater) => {
      if (!activeKeyRef.current) return;
      setData((prev) => {
        const nextVal = typeof updater === 'function' ? updater(prev) : updater;
        if (nextVal !== undefined && nextVal !== null) {
          setCachedQuery(activeKeyRef.current, nextVal);
        }
        return nextVal;
      });
    },
    []
  );

  return {
    data,
    loading,
    isFetching,
    error,
    refetch,
    mutate,
  };
};

export default useApiQuery;
