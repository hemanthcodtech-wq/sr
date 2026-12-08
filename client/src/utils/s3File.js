const getApiBaseUrl = () => {
  const envUrl = import.meta.env.VITE_API_URL;
  if (!envUrl) return '/api';
  if (envUrl.startsWith('/')) return envUrl;
  const trimmed = envUrl.replace(/\/+$/, '');
  return trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`;
};

const isS3Reference = (urlOrKey = '', s3Key = '') => {
  if (s3Key) return true;
  if (!urlOrKey || typeof urlOrKey !== 'string') return false;
  const trimmed = urlOrKey.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return false;
  if (/amazonaws\.com/i.test(trimmed) || trimmed.includes('/api/files/')) return true;
  return !/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('/');
};

/**
 * Resolve any S3 object URL or key to the backend public S3 view endpoint
 * so private S3 buckets render cleanly across origins without 403 errors.
 */
export const getS3ViewUrl = (urlOrKey, s3Key = '') => {
  if (!urlOrKey && !s3Key) return '';
  if (urlOrKey && (urlOrKey.startsWith('data:') || urlOrKey.startsWith('blob:'))) {
    return urlOrKey;
  }
  if (!isS3Reference(urlOrKey, s3Key)) return urlOrKey;

  const base = getApiBaseUrl();
  if (urlOrKey && urlOrKey.includes('/api/files/')) {
    try {
      const parsed = new URL(urlOrKey, 'http://localhost');
      const qpKey = parsed.searchParams.get('key');
      const qpUrl = parsed.searchParams.get('url');
      if (qpKey) return `${base}/files/view?key=${encodeURIComponent(qpKey)}`;
      if (qpUrl) return `${base}/files/view?url=${encodeURIComponent(qpUrl)}`;
    } catch {
      // fall through
    }
  }

  if (s3Key) {
    return `${base}/files/view?key=${encodeURIComponent(s3Key)}`;
  }

  const trimmed = String(urlOrKey || '').trim();
  if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('/')) {
    return `${base}/files/view?key=${encodeURIComponent(trimmed)}`;
  }
  return `${base}/files/view?url=${encodeURIComponent(trimmed)}`;
};

/**
 * Build a backend download URL for files/images stored in AWS S3
 */
export const getS3DownloadUrl = (urlOrKey, filename) => {
  if (!urlOrKey) return '';
  if (urlOrKey.startsWith('data:')) return urlOrKey;
  const base = getApiBaseUrl();
  const params = new URLSearchParams({ url: urlOrKey });
  if (filename) params.set('filename', filename);
  return `${base}/files/download?${params.toString()}`;
};
