const zlib = require('zlib');

/**
 * High-concurrency in-memory response cache with pre-compressed gzip buffers
 * and single-flight request coalescing.
 * Prevents DB/CPU/JSON stampedes when many users request catalog/store/banner data simultaneously.
 */

const MAX_ENTRIES = 600;
const cacheStore = new Map();
const inFlightRequests = new Map();

const pruneIfNeeded = () => {
  if (cacheStore.size < MAX_ENTRIES) return;
  const now = Date.now();
  for (const [key, entry] of cacheStore.entries()) {
    if (entry.expiresAt <= now) {
      cacheStore.delete(key);
    }
  }
  while (cacheStore.size >= MAX_ENTRIES) {
    const oldestKey = cacheStore.keys().next().value;
    if (!oldestKey) break;
    cacheStore.delete(oldestKey);
  }
};

const getOriginKey = (req) => {
  if (process.env.BACKEND_URL) return process.env.BACKEND_URL.replace(/\/+$/, '');
  const host = req.get?.('host') || '';
  return host ? `${req.protocol}://${host}` : 'default';
};

const buildCacheKey = (namespace, req) => `${namespace}::${getOriginKey(req)}::${req.originalUrl || req.url}`;

const sendCachedEntry = (req, res, entry, cacheControl, cacheStatus) => {
  if (cacheControl) {
    res.setHeader('Cache-Control', cacheControl);
  }
  res.setHeader('X-Cache', cacheStatus);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Vary', 'Accept-Encoding');

  const acceptsGzip = /\bgzip\b/i.test(req.headers['accept-encoding'] || '');
  if (acceptsGzip && entry.gzipPayload) {
    res.setHeader('Content-Encoding', 'gzip');
    return res.status(entry.statusCode).end(entry.gzipPayload);
  }

  return res.status(entry.statusCode).send(entry.payload);
};

/**
 * Invalidate one or more cache namespaces (e.g. 'products', 'stores', 'banners', 'settings', 'plans').
 */
const invalidateCache = (...namespaces) => {
  const targets = namespaces.flat().filter(Boolean);
  if (targets.length === 0) {
    cacheStore.clear();
    return;
  }
  for (const key of cacheStore.keys()) {
    if (targets.some((ns) => key.startsWith(`${ns}::`))) {
      cacheStore.delete(key);
    }
  }
};

/**
 * Express middleware that caches successful GET JSON payloads in RAM (plus pre-gzipped Buffer)
 * and coalesces concurrent identical cache-misses into a single execution.
 */
const cacheResponse = (namespace, ttlMs = 30000, cacheControl = 'public, max-age=30, stale-while-revalidate=60') => {
  return (req, res, next) => {
    if (req.method !== 'GET') return next();

    const cacheKey = buildCacheKey(namespace, req);
    const now = Date.now();
    const hit = cacheStore.get(cacheKey);

    if (hit && hit.expiresAt > now) {
      return sendCachedEntry(req, res, hit, cacheControl, 'HIT');
    }

    if (hit) {
      cacheStore.delete(cacheKey);
    }

    // Coalesce concurrent cache misses for the exact same key
    const pending = inFlightRequests.get(cacheKey);
    if (pending) {
      return pending
        .then((entry) => {
          if (res.headersSent) return;
          return sendCachedEntry(req, res, entry, cacheControl, 'COALESCED');
        })
        .catch(() => next());
    }

    let resolveFlight;
    let rejectFlight;
    const flightPromise = new Promise((resolve, reject) => {
      resolveFlight = resolve;
      rejectFlight = reject;
    });
    inFlightRequests.set(cacheKey, flightPromise);

    let settled = false;
    const finishFlight = (ok, val) => {
      if (settled) return;
      settled = true;
      inFlightRequests.delete(cacheKey);
      if (ok) resolveFlight(val);
      else rejectFlight(val);
    };

    const origSend = res.send.bind(res);
    res.send = (body) => {
      if (res.statusCode >= 200 && res.statusCode < 300 && typeof body === 'string') {
        pruneIfNeeded();
        let gzipPayload = null;
        if (Buffer.byteLength(body) >= 1024) {
          try {
            gzipPayload = zlib.gzipSync(body, { level: 6 });
          } catch {
            gzipPayload = null;
          }
        }
        const entry = {
          statusCode: res.statusCode,
          payload: body,
          gzipPayload,
          expiresAt: Date.now() + ttlMs,
        };
        cacheStore.set(cacheKey, entry);
        if (cacheControl && !res.getHeader('Cache-Control')) {
          res.setHeader('Cache-Control', cacheControl);
        }
        res.setHeader('X-Cache', 'MISS');
        finishFlight(true, entry);
      } else {
        finishFlight(false, new Error('Non-cacheable response'));
      }
      return origSend(body);
    };

    res.on('close', () => {
      if (!settled) {
        finishFlight(false, new Error('Response closed'));
      }
    });

    next();
  };
};

module.exports = {
  cacheResponse,
  invalidateCache,
};
