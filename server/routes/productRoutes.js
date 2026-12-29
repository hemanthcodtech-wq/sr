const express = require('express');
const router = express.Router();
const {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  getVendorProducts,
  getCategories,
  uploadProductImage,
  uploadProductImages,
  scrapeProductPreview,
  getSourcingTemplatesController,
  getProductAnalytics,
  addProductReview,
} = require('../controllers/productController');
const { protect, authorize } = require('../middleware/auth');
const upload = require('../middleware/upload');
const { cacheResponse } = require('../utils/responseCache');

router.get('/', cacheResponse('products', 30000, 'public, max-age=30, stale-while-revalidate=60'), getProducts);
router.get('/categories', cacheResponse('products', 60000, 'public, max-age=60, stale-while-revalidate=120'), getCategories);
router.get('/sourcing-templates', protect, authorize('vendor', 'admin'), getSourcingTemplatesController);
router.get('/vendor/mine', protect, authorize('vendor', 'admin'), getVendorProducts);
router.get('/vendor/my-products', protect, authorize('vendor', 'admin'), getVendorProducts);
router.get('/:id/analytics', protect, authorize('vendor', 'admin'), getProductAnalytics);
router.get('/:id', cacheResponse('products', 30000, 'public, max-age=30, stale-while-revalidate=60'), getProductById);
router.post('/:id/reviews', addProductReview);

router.post('/scrape-preview', protect, authorize('vendor', 'admin'), scrapeProductPreview);
router.post('/', protect, authorize('vendor', 'admin'), createProduct);
router.put('/:id', protect, authorize('vendor', 'admin'), updateProduct);
router.delete('/:id', protect, authorize('vendor', 'admin'), deleteProduct);
router.post('/upload-image', protect, authorize('vendor', 'admin'), upload.single('image'), uploadProductImage);
router.post('/upload-images', protect, authorize('vendor', 'admin'), upload.array('images', 8), uploadProductImages);

module.exports = router;
