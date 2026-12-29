const path = require('path');
const {
  uploadToS3,
  getFileFromS3,
  getSignedS3Url,
  listFilesInS3,
  deleteFromS3,
  extractS3Key,
  isS3Configured,
} = require('../config/s3');

// Bounded in-memory presigned URL cache so S3 image views offload directly to S3 CDN
// instead of streaming megabytes through the Node/EC2 server under concurrent load.
const SIGNED_VIEW_CACHE_MAX = 2500;
const SIGNED_VIEW_TTL_MS = 45 * 60 * 1000;
const signedViewCache = new Map();

const getCachedPresignedViewUrl = async (keyOrUrl) => {
  const cleanKey = extractS3Key(keyOrUrl);
  if (!cleanKey) return null;

  const now = Date.now();
  const cached = signedViewCache.get(cleanKey);
  if (cached && cached.expiresAt > now) {
    return cached.url;
  }

  const url = await getSignedS3Url(cleanKey, { expiresIn: 3600 });
  if (signedViewCache.size >= SIGNED_VIEW_CACHE_MAX) {
    const oldest = signedViewCache.keys().next().value;
    if (oldest) signedViewCache.delete(oldest);
  }
  signedViewCache.set(cleanKey, {
    url,
    expiresAt: now + SIGNED_VIEW_TTL_MS,
  });
  return url;
};

// @desc    Upload a single image or file to AWS S3
// @route   POST /api/files/upload
// @access  Private
exports.uploadSingleFile = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Please provide a file to upload' });
    }

    const folder = req.body.folder || 'multivendor_uploads';
    const result = await uploadToS3(
      req.file.buffer,
      folder,
      req.file.originalname,
      req.file.mimetype
    );

    res.status(201).json({
      success: true,
      url: result.secure_url,
      key: result.key,
      bucket: result.bucket,
      contentType: result.contentType,
      viewUrl: `/api/files/view?key=${encodeURIComponent(result.key)}`,
      downloadUrl: `/api/files/download?key=${encodeURIComponent(result.key)}`,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Upload multiple images or files to AWS S3
// @route   POST /api/files/upload-multiple
// @access  Private
exports.uploadMultipleFiles = async (req, res, next) => {
  try {
    const files = req.files || (req.file ? [req.file] : []);
    if (!files.length) {
      return res.status(400).json({ success: false, message: 'Please provide one or more files' });
    }

    const folder = req.body.folder || 'multivendor_uploads';
    const uploaded = await Promise.all(
      files.map(async (file) => {
        const result = await uploadToS3(file.buffer, folder, file.originalname, file.mimetype);
        return {
          originalName: file.originalname,
          url: result.secure_url,
          key: result.key,
          contentType: result.contentType,
          viewUrl: `/api/files/view?key=${encodeURIComponent(result.key)}`,
          downloadUrl: `/api/files/download?key=${encodeURIComponent(result.key)}`,
        };
      })
    );

    res.status(201).json({
      success: true,
      count: uploaded.length,
      files: uploaded,
      urls: uploaded.map((f) => f.url),
    });
  } catch (err) {
    next(err);
  }
};

// @desc    List files saved in AWS S3
// @route   GET /api/files/list
// @access  Private (Admin / Vendor)
exports.listS3Files = async (req, res, next) => {
  try {
    const { prefix = '', limit = 100 } = req.query;
    const data = await listFilesInS3(prefix, limit);
    res.status(200).json({
      success: true,
      ...data,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Stream/fetch an image or file inline from AWS S3 (or redirect directly to cached S3 presigned URL)
// @route   GET /api/files/view
// @access  Public
exports.viewS3File = async (req, res, next) => {
  try {
    const keyOrUrl = req.query.key || req.query.url;
    if (!keyOrUrl) {
      return res.status(400).json({ success: false, message: 'key or url query parameter is required' });
    }

    // Offload image/media transfer directly to AWS S3 via cached 302 presigned redirect unless ?proxy=1 is requested
    if (req.query.proxy !== '1' && process.env.AWS_S3_PROXY_ONLY !== 'true' && isS3Configured()) {
      try {
        const signedUrl = await getCachedPresignedViewUrl(keyOrUrl);
        if (signedUrl) {
          res.setHeader('Cache-Control', 'public, max-age=1800, stale-while-revalidate=3600');
          res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
          return res.redirect(302, signedUrl);
        }
      } catch (signErr) {
        console.warn('[S3 Presign View Fallback]:', signErr.message);
      }
    }

    const file = await getFileFromS3(keyOrUrl);
    if (file.etag && req.headers['if-none-match'] === file.etag) {
      return res.status(304).end();
    }

    res.setHeader('Content-Type', file.contentType || 'application/octet-stream');
    if (file.contentLength) {
      res.setHeader('Content-Length', file.contentLength);
    }
    if (file.etag) {
      res.setHeader('ETag', file.etag);
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Content-Disposition', `inline; filename="${path.basename(file.key)}"`);

    file.stream.on('error', (streamErr) => {
      if (!res.headersSent) {
        next(streamErr);
      } else {
        res.end();
      }
    });
    file.stream.pipe(res);
  } catch (err) {
    if (err.name === 'NoSuchKey' || err.$metadata?.httpStatusCode === 404) {
      return res.status(404).json({ success: false, message: 'File not found in S3' });
    }
    next(err);
  }
};

// @desc    Download an image or file from AWS S3 as attachment
// @route   GET /api/files/download
// @access  Public
exports.downloadS3File = async (req, res, next) => {
  try {
    const keyOrUrl = req.query.key || req.query.url;
    if (!keyOrUrl) {
      return res.status(400).json({ success: false, message: 'key or url query parameter is required' });
    }

    const file = await getFileFromS3(keyOrUrl);
    const downloadName = req.query.filename
      ? path.basename(String(req.query.filename))
      : path.basename(file.key);

    res.setHeader('Content-Type', file.contentType || 'application/octet-stream');
    if (file.contentLength) {
      res.setHeader('Content-Length', file.contentLength);
    }
    res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);

    file.stream.pipe(res);
  } catch (err) {
    if (err.name === 'NoSuchKey' || err.$metadata?.httpStatusCode === 404) {
      return res.status(404).json({ success: false, message: 'File not found in S3' });
    }
    next(err);
  }
};

// @desc    Generate a presigned S3 URL for viewing or downloading
// @route   GET /api/files/signed-url
// @access  Public
exports.getPresignedUrl = async (req, res, next) => {
  try {
    const keyOrUrl = req.query.key || req.query.url;
    if (!keyOrUrl) {
      return res.status(400).json({ success: false, message: 'key or url query parameter is required' });
    }

    const download = req.query.download === 'true';
    const expiresIn = Number(req.query.expiresIn) || 3600;
    const filename = req.query.filename;

    const signedUrl = await getSignedS3Url(keyOrUrl, { expiresIn, download, filename });
    res.status(200).json({
      success: true,
      key: extractS3Key(keyOrUrl),
      signedUrl,
      expiresIn,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Delete a file from AWS S3
// @route   DELETE /api/files
// @access  Private (Admin)
exports.deleteS3File = async (req, res, next) => {
  try {
    const keyOrUrl = req.query.key || req.query.url || req.body?.key || req.body?.url;
    if (!keyOrUrl) {
      return res.status(400).json({ success: false, message: 'key or url is required' });
    }

    await deleteFromS3(keyOrUrl);
    res.status(200).json({
      success: true,
      message: 'File deleted from S3 successfully',
      key: extractS3Key(keyOrUrl),
    });
  } catch (err) {
    next(err);
  }
};
