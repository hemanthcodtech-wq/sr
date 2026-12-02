const express = require('express');
const router = express.Router();
const upload = require('../middleware/upload');
const { protect, authorize } = require('../middleware/auth');
const {
  uploadSingleFile,
  uploadMultipleFiles,
  listS3Files,
  viewS3File,
  downloadS3File,
  getPresignedUrl,
  deleteS3File,
} = require('../controllers/fileController');

// Upload endpoints
router.post('/upload', protect, upload.single('file'), uploadSingleFile);
router.post('/upload-multiple', protect, upload.array('files', 10), uploadMultipleFiles);

// Fetch, stream, download & list endpoints
router.get('/list', protect, authorize('admin', 'vendor'), listS3Files);
router.get('/view', viewS3File);
router.get('/download', downloadS3File);
router.get('/signed-url', getPresignedUrl);

// Delete endpoint
router.delete('/', protect, authorize('admin'), deleteS3File);

module.exports = router;
