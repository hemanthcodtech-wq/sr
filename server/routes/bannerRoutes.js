const express = require('express');
const router = express.Router();
const upload = require('../middleware/upload');
const { protect, authorize } = require('../middleware/auth');
const { cacheResponse } = require('../utils/responseCache');
const {
  getActiveBanners,
  getStoreBanners,
  getAllBannersAdmin,
  createBanner,
  updateBanner,
  toggleBannerActive,
  deleteBanner,
  getVendorBanners,
  createVendorBanner,
  updateVendorBanner,
  toggleVendorBannerActive,
  deleteVendorBanner,
} = require('../controllers/bannerController');

// Public routes to fetch active banners for homepage and individual vendor stores
router.get('/', cacheResponse('banners', 60000, 'public, max-age=60, stale-while-revalidate=120'), getActiveBanners);
router.get('/store/:storeIdOrSlug', cacheResponse('banners', 45000, 'public, max-age=45, stale-while-revalidate=90'), getStoreBanners);

// Vendor-only store carousel management routes
router.get('/vendor/mine', protect, authorize('vendor', 'admin'), getVendorBanners);
router.post('/vendor', protect, authorize('vendor', 'admin'), upload.single('image'), createVendorBanner);
router.put('/vendor/:id', protect, authorize('vendor', 'admin'), upload.single('image'), updateVendorBanner);
router.patch('/vendor/:id/toggle', protect, authorize('vendor', 'admin'), toggleVendorBannerActive);
router.delete('/vendor/:id', protect, authorize('vendor', 'admin'), deleteVendorBanner);

// Admin-only management routes
router.get('/admin', protect, authorize('admin'), getAllBannersAdmin);
router.post('/', protect, authorize('admin'), upload.single('image'), createBanner);
router.put('/:id', protect, authorize('admin'), upload.single('image'), updateBanner);
router.patch('/:id/toggle', protect, authorize('admin'), toggleBannerActive);
router.delete('/:id', protect, authorize('admin'), deleteBanner);

module.exports = router;

