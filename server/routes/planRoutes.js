const express = require('express');
const router = express.Router();
const {
  getPlans,
  getAllPlansAdmin,
  getPlanById,
  createPlan,
  updatePlan,
  deletePlan,
} = require('../controllers/planController');
const { protect, authorize } = require('../middleware/auth');
const { cacheResponse } = require('../utils/responseCache');

router.get('/', cacheResponse('plans', 60000, 'public, max-age=60, stale-while-revalidate=120'), getPlans);
router.get('/admin', protect, authorize('admin'), getAllPlansAdmin);
router.post('/admin', protect, authorize('admin'), createPlan);
router.put('/admin/:id', protect, authorize('admin'), updatePlan);
router.delete('/admin/:id', protect, authorize('admin'), deletePlan);
router.get('/:id', getPlanById);
router.post('/', protect, authorize('admin'), createPlan);
router.put('/:id', protect, authorize('admin'), updatePlan);
router.delete('/:id', protect, authorize('admin'), deletePlan);

module.exports = router;
