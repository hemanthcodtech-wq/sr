const express = require('express');
const dotenv = require('dotenv');
const cors = require('cors');
const morgan = require('morgan');
const path = require('path');
const zlib = require('zlib');

// Load environment variables
dotenv.config();

const { normalizeS3UrlForClient } = require('./config/s3');
const { invalidateCache } = require('./utils/responseCache');

// Connect to Database
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const ensureAdmin = require('./utils/ensureAdmin');
connectDB();

mongoose.connection.once('open', () => {
  ensureAdmin().catch((err) => {
    console.warn('[Admin Sync Note]:', err.message);
  });
});

const app = express();
app.set('trust proxy', 1);

// Middlewares
app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin || origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:')) {
        callback(null, true);
      } else {
        callback(null, true);
      }
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Lightweight Gzip compression for JSON/text API responses (> 1KB) when not already encoded
app.use((req, res, next) => {
  const acceptsGzip = /\bgzip\b/i.test(req.headers['accept-encoding'] || '');
  if (!acceptsGzip || req.path.startsWith('/api/files/')) {
    return next();
  }

  const origSend = res.send.bind(res);
  res.send = (body) => {
    if (
      res.headersSent ||
      res.getHeader('Content-Encoding') ||
      (typeof body !== 'string' && !Buffer.isBuffer(body))
    ) {
      return origSend(body);
    }

    const byteLen = Buffer.isBuffer(body) ? body.length : Buffer.byteLength(body);
    if (byteLen < 1024) {
      return origSend(body);
    }

    try {
      const compressed = zlib.gzipSync(body, { level: 6 });
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.removeHeader('Content-Length');
      return res.end(compressed);
    } catch {
      return origSend(body);
    }
  };

  next();
});

// Auto-invalidate public response caches after write mutations succeed
app.use((req, res, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return next();
  }
  res.on('finish', () => {
    if (res.statusCode < 200 || res.statusCode >= 400) return;
    const p = req.path || '';
    if (p.startsWith('/api/products')) invalidateCache('products', 'stores');
    else if (p.startsWith('/api/banners')) invalidateCache('banners');
    else if (p.startsWith('/api/vendors')) invalidateCache('stores', 'products');
    else if (p.startsWith('/api/plans')) invalidateCache('plans');
    else if (p.startsWith('/api/admin')) invalidateCache('products', 'stores', 'banners', 'plans', 'settings');
    else if (p.startsWith('/api/orders')) invalidateCache('products');
  });
  next();
});

// Rewrite S3 URLs / relative /api/files/ paths in JSON responses so private S3 assets load cross-origin
app.use((req, res, next) => {
  const origJson = res.json.bind(res);
  res.json = (body) => {
    if (!body || typeof body !== 'object') {
      return origJson(body);
    }
    try {
      const host = req.get('host');
      const backendOrigin = process.env.BACKEND_URL
        ? process.env.BACKEND_URL.replace(/\/+$/, '')
        : host
        ? `${req.protocol}://${host}`
        : '';

      if (!backendOrigin) return origJson(body);

      const serialized = JSON.stringify(body, (_key, val) =>
        typeof val === 'string' ? normalizeS3UrlForClient(val, backendOrigin) : val
      );
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.send(serialized);
    } catch {
      return origJson(body);
    }
  };
  next();
});

if (process.env.NODE_ENV !== 'production') {
  app.use(morgan('dev'));
}

// Route Imports
const authRoutes = require('./routes/authRoutes');
const planRoutes = require('./routes/planRoutes');
const vendorRoutes = require('./routes/vendorRoutes');
const productRoutes = require('./routes/productRoutes');
const orderRoutes = require('./routes/orderRoutes');
const settlementRoutes = require('./routes/settlementRoutes');
const adminRoutes = require('./routes/adminRoutes');
const contactRoutes = require('./routes/contactRoutes');
const couponRoutes = require('./routes/couponRoutes');
const deodapRoutes = require('./routes/deodapRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const bannerRoutes = require('./routes/bannerRoutes');
const fileRoutes = require('./routes/fileRoutes');
const errorHandler = require('./middleware/errorHandler');

// Mount Routes
app.use('/api/auth', authRoutes);
app.use('/api/plans', planRoutes);
app.use('/api/vendors', vendorRoutes);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/settlements', settlementRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/coupons', couponRoutes);
app.use('/api/deodap', deodapRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/banners', bannerRoutes);
app.use('/api/files', fileRoutes);

// Health Check API
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'online',
    timestamp: new Date().toISOString(),
    service: 'Amezon.online Multi-Vendor Marketplace API',
    customerPortal: 'active',
  });
});

// Centralized Error Handling Middleware
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, () => {
  console.log(`[Server] Amezon.online Multi-Vendor Backend running on port ${PORT}`);
  console.log(`[Server] Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`[Server] Health Check: http://localhost:${PORT}/api/health`);

  // Initialize automated 24-hour periodic store plan expiry & reminder sweeper
  try {
    const { initDailySweeper } = require('./services/planSweeperService');
    initDailySweeper();
    console.log('[Server] Daily Store Plan Expiry Sweeper initialized.');
  } catch (sweeperErr) {
    console.warn('[Server] Could not initialize plan sweeper:', sweeperErr.message);
  }
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (err) => {
  console.error(`[Server Error] ${err.message}`);
});
