const getApiBaseUrl = () => {
  const envUrl = import.meta.env.VITE_API_URL;
  if (!envUrl) return '/api';
  if (envUrl.startsWith('/')) return envUrl;
  const trimmed = envUrl.replace(/\/+$/, '');
  return trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`;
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
