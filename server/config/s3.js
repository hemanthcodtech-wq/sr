const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const { NodeHttpHandler } = require('@smithy/node-http-handler');
const http = require('http');
const https = require('https');
const path = require('path');

const REGION = process.env.AWS_REGION || 'ap-south-1';
const BUCKET = process.env.AWS_S3_BUCKET || '';

const s3Config = {
  region: REGION,
  requestHandler: new NodeHttpHandler({
    connectionTimeout: 5000,
    socketTimeout: 15000,
    httpAgent: new http.Agent({ keepAlive: true, maxSockets: 128 }),
    httpsAgent: new https.Agent({ keepAlive: true, maxSockets: 128 }),
  }),
};

if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
  s3Config.credentials = {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  };
}

if (process.env.AWS_S3_ENDPOINT) {
  s3Config.endpoint = process.env.AWS_S3_ENDPOINT;
  s3Config.forcePathStyle = process.env.AWS_S3_FORCE_PATH_STYLE === 'true';
}

const s3Client = new S3Client(s3Config);

const isS3Configured = () => {
  const bucket = process.env.AWS_S3_BUCKET;
  const keyId = process.env.AWS_ACCESS_KEY_ID;
  const secret = process.env.AWS_SECRET_ACCESS_KEY;
  return Boolean(
    bucket &&
      !bucket.startsWith('your_') &&
      keyId &&
      !keyId.startsWith('your_') &&
      secret &&
      !secret.startsWith('your_')
  );
};

const MIME_MAP = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.csv': 'text/csv',
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json',
};

const getContentType = (filename = '', explicitMime = '') => {
  if (explicitMime && explicitMime !== 'application/octet-stream') {
    return explicitMime;
  }
  const ext = path.extname(filename).toLowerCase();
  return MIME_MAP[ext] || 'application/octet-stream';
};

const sanitizeFilename = (originalname = 'upload') => {
  const ext = path.extname(originalname || '').toLowerCase();
  const base = path
    .basename(originalname || 'file', ext)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 60);
  const rand = Math.random().toString(36).substring(2, 8);
  return `${Date.now()}-${rand}-${base || 'file'}${ext}`;
};

const extractS3Key = (keyOrUrl = '') => {
  if (!keyOrUrl || typeof keyOrUrl !== 'string') return '';
  const trimmed = keyOrUrl.trim();

  // Handle proxy URL like /api/files/view?key=... or .../api/files/download?key=...
  if (trimmed.includes('/api/files/')) {
    try {
      const parsed = new URL(trimmed, 'http://localhost');
      const qpKey = parsed.searchParams.get('key');
      if (qpKey) return decodeURIComponent(qpKey).replace(/^\/+/, '');
    } catch {
      // fall through
    }
  }

  // Handle full S3 or custom CDN URL
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      let pathname = decodeURIComponent(parsed.pathname).replace(/^\/+/, '');
      const bucket = process.env.AWS_S3_BUCKET || '';
      if (bucket && pathname.startsWith(`${bucket}/`)) {
        pathname = pathname.slice(bucket.length + 1);
      }
      return pathname;
    } catch {
      return trimmed.replace(/^\/+/, '');
    }
  }

  return trimmed.replace(/^\/+/, '');
};

const buildS3PublicUrl = (key) => {
  const cleanKey = extractS3Key(key);
  if (!cleanKey) return '';

  const customPublicUrl = process.env.AWS_S3_PUBLIC_URL;
  if (customPublicUrl) {
    return `${customPublicUrl.replace(/\/+$/, '')}/${cleanKey}`;
  }

  if (process.env.AWS_S3_ACCESS_MODE === 'direct') {
    const bucket = process.env.AWS_S3_BUCKET || BUCKET;
    const region = process.env.AWS_REGION || REGION;
    return `https://${bucket}.s3.${region}.amazonaws.com/${cleanKey}`;
  }

  const backendUrl = (process.env.BACKEND_URL || '').replace(/\/+$/, '');
  return `${backendUrl}/api/files/view?key=${encodeURIComponent(cleanKey)}`;
};

/**
 * Rewrite raw S3 bucket URLs or relative /api/files/ paths in API responses
 * to full backend proxy view/download URLs so private S3 buckets display cleanly.
 */
const normalizeS3UrlForClient = (value, backendOrigin = '') => {
  if (!value || typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed) return value;

  const cleanOrigin = String(backendOrigin || '').replace(/\/+$/, '');

  if (trimmed.startsWith('/api/files/')) {
    return cleanOrigin ? `${cleanOrigin}${trimmed}` : trimmed;
  }

  if (
    /^https?:\/\/[^/]*\.s3([.-][a-z0-9-]+)?\.amazonaws\.com\//i.test(trimmed) ||
    /^https?:\/\/s3([.-][a-z0-9-]+)?\.amazonaws\.com\//i.test(trimmed)
  ) {
    if (process.env.AWS_S3_ACCESS_MODE === 'direct' || process.env.AWS_S3_PUBLIC_URL || !isS3Configured()) {
      return value;
    }
    const key = extractS3Key(trimmed);
    if (key) {
      return `${cleanOrigin}/api/files/view?key=${encodeURIComponent(key)}`;
    }
    return `${cleanOrigin}/api/files/view?url=${encodeURIComponent(trimmed)}`;
  }

  return value;
};

/**
 * Upload a file buffer to AWS S3
 */
const uploadToS3 = async (
  fileBuffer,
  folder = 'multivendor_ecommerce',
  originalname = 'upload',
  mimetype = ''
) => {
  if (!isS3Configured()) {
    throw new Error(
      'AWS S3 is not configured. Please set AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION, and AWS_S3_BUCKET in server/.env'
    );
  }

  const bucket = process.env.AWS_S3_BUCKET;
  const cleanFolder = String(folder || 'uploads').replace(/^\/+|\/+$/g, '');
  const filename = sanitizeFilename(originalname);
  const key = cleanFolder ? `${cleanFolder}/${filename}` : filename;
  const contentType = getContentType(originalname, mimetype);

  const params = {
    Bucket: bucket,
    Key: key,
    Body: fileBuffer,
    ContentType: contentType,
  };

  if (process.env.AWS_S3_ACL) {
    params.ACL = process.env.AWS_S3_ACL;
  }

  await s3Client.send(new PutObjectCommand(params));

  const url = buildS3PublicUrl(key);
  return {
    secure_url: url,
    url,
    key,
    public_id: key,
    bucket,
    region: process.env.AWS_REGION || REGION,
    contentType,
  };
};

/**
 * Fetch a file stream & metadata from AWS S3
 */
const getFileFromS3 = async (keyOrUrl) => {
  if (!isS3Configured()) {
    throw new Error('AWS S3 is not configured.');
  }

  const key = extractS3Key(keyOrUrl);
  if (!key) {
    throw new Error('Invalid S3 object key');
  }

  const response = await s3Client.send(
    new GetObjectCommand({
      Bucket: process.env.AWS_S3_BUCKET,
      Key: key,
    })
  );

  return {
    key,
    stream: response.Body,
    contentType: response.ContentType || getContentType(key),
    contentLength: response.ContentLength,
    etag: response.ETag,
    lastModified: response.LastModified,
  };
};

/**
 * Generate a presigned URL for viewing or downloading an S3 object
 */
const getSignedS3Url = async (keyOrUrl, { expiresIn = 3600, download = false, filename } = {}) => {
  if (!isS3Configured()) {
    throw new Error('AWS S3 is not configured.');
  }

  const key = extractS3Key(keyOrUrl);
  if (!key) {
    throw new Error('Invalid S3 object key');
  }

  const commandParams = {
    Bucket: process.env.AWS_S3_BUCKET,
    Key: key,
  };

  if (download) {
    const safeName = path.basename(filename || key);
    commandParams.ResponseContentDisposition = `attachment; filename="${safeName}"`;
  }

  const command = new GetObjectCommand(commandParams);
  return getSignedUrl(s3Client, command, { expiresIn: Number(expiresIn) || 3600 });
};

/**
 * List files stored in S3 under an optional prefix
 */
const listFilesInS3 = async (prefix = '', maxKeys = 100) => {
  if (!isS3Configured()) {
    throw new Error('AWS S3 is not configured.');
  }

  const response = await s3Client.send(
    new ListObjectsV2Command({
      Bucket: process.env.AWS_S3_BUCKET,
      Prefix: prefix ? String(prefix).replace(/^\/+/, '') : undefined,
      MaxKeys: Math.min(Math.max(Number(maxKeys) || 100, 1), 1000),
    })
  );

  const files = (response.Contents || []).map((obj) => ({
    key: obj.Key,
    size: obj.Size,
    lastModified: obj.LastModified,
    etag: obj.ETag,
    url: buildS3PublicUrl(obj.Key),
    viewUrl: `/api/files/view?key=${encodeURIComponent(obj.Key)}`,
    downloadUrl: `/api/files/download?key=${encodeURIComponent(obj.Key)}`,
  }));

  return {
    count: files.length,
    isTruncated: Boolean(response.IsTruncated),
    files,
  };
};

/**
 * Delete a file from AWS S3 by key or URL
 */
const deleteFromS3 = async (keyOrUrl) => {
  const key = extractS3Key(keyOrUrl);
  if (!key || key.startsWith('mock_') || !isS3Configured()) return;

  try {
    return await s3Client.send(
      new DeleteObjectCommand({
        Bucket: process.env.AWS_S3_BUCKET,
        Key: key,
      })
    );
  } catch (err) {
    console.warn('[S3 Delete Error]:', err.message);
  }
};

module.exports = {
  s3Client,
  isS3Configured,
  uploadToS3,
  getFileFromS3,
  getSignedS3Url,
  listFilesInS3,
  deleteFromS3,
  extractS3Key,
  buildS3PublicUrl,
  normalizeS3UrlForClient,
};
