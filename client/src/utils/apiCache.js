import api from '../services/api';

/**
 * Shared client-side SWR query cache + in-flight request deduplicator.
 * Prevents duplicate parallel API calls across components and gives instant
 * navigation when returning to Home, Products, Stores, or ProductDetail.
 */
const MAX_CACHE_ENTRIES = 250;
const cache = new Map();
const inFlight = new Map();

export const API_CACHE_INVALIDATE_EVENT = 'sr-api-cache-invalidate';

const pruneCache = () => {
  if (cache.size < MAX_CACHE_ENTRIES) return;
  const oldestKey = cache.keys().next().value;
  if (oldestKey) cache.delete(oldestKey);
};

export const buildQueryKey = (url, params) => {
  if (!url) return '';
  if (!params || typeof params !== 'object') return String(url);
  const sortedKeys = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .sort();
  if (sortedKeys.length === 0) return String(url);
  const qs = sortedKeys.map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(params[k])}`).join('&');
  return url.includes('?') ? `${url}&${qs}` : `${url}?${qs}`;
};

export const getCachedQuery = (key) => {
  if (!key) return null;
  const entry = cache.get(key);
  if (!entry) return null;
  return entry;
};

export const setCachedQuery = (key, data) => {
  if (!key) return;
  pruneCache();
  cache.set(key, { data, updatedAt: Date.now() });
};

const clearCacheByPrefix = (prefix = '') => {
  if (!prefix) {
    cache.clear();
  } else {
    for (const key of cache.keys()) {
      if (key.startsWith(prefix)) {
        cache.delete(key);
      }
    }
  }
};

if (typeof window !== 'undefined') {
  window.addEventListener(API_CACHE_INVALIDATE_EVENT, (evt) => {
    clearCacheByPrefix(evt?.detail?.prefix || '');
  });
}

export const invalidateApiCache = (prefix = '') => {
  clearCacheByPrefix(prefix);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(API_CACHE_INVALIDATE_EVENT, { detail: { prefix } }));
  }
};

/**
 * Fetch a GET endpoint with deduplication of concurrent identical requests.
 */
export const fetchWithDedup = async (key, requestConfig = {}) => {
  if (inFlight.has(key)) {
    return inFlight.get(key);
  }

  const reqPromise = api
    .get(key, requestConfig)
    .then((res) => {
      if (res?.data !== undefined) {
        setCachedQuery(key, res.data);
      }
      return res.data;
    })
    .finally(() => {
      inFlight.delete(key);
    });

  inFlight.set(key, reqPromise);
  return reqPromise;
};

/**
 * Warm cache proactively (e.g. on link hover or initial layout boot).
 */
export const prefetchApiQuery = async (url, { params, staleTime = 45000 } = {}) => {
  const key = buildQueryKey(url, params);
  if (!key) return null;
  const existing = getCachedQuery(key);
  if (existing && Date.now() - existing.updatedAt < staleTime) {
    return existing.data;
  }
  try {
    return await fetchWithDedup(key);
  } catch {
    return null;
  }
};
