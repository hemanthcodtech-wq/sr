const mongoose = require('mongoose');
const Banner = require('../models/Banner');
const Store = require('../models/Store');
const { uploadToS3, deleteFromS3 } = require('../config/s3');

const PLATFORM_BANNER_FILTER = {
  $or: [{ vendor: null }, { vendor: { $exists: false } }],
};

const toStoreSlug = (name = '') =>
  String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const resolvePublicStore = async (idOrSlug = '') => {
  const cleanParam = decodeURIComponent(String(idOrSlug || '')).trim();
  if (!cleanParam) return null;

  if (mongoose.Types.ObjectId.isValid(cleanParam)) {
    return Store.findOne({
      $or: [{ _id: cleanParam }, { vendor: cleanParam }],
      status: 'active',
    }).select('_id vendor storeName slug');
  }

  const lowerSlug = cleanParam.toLowerCase();
  const bySlug = await Store.findOne({ slug: lowerSlug, status: 'active' }).select(
    '_id vendor storeName slug'
  );
  if (bySlug) return bySlug;

  const activeStores = await Store.find({ status: 'active' }).select('_id vendor storeName slug');
  return (
    activeStores.find(
      (s) => toStoreSlug(s.storeName) === lowerSlug || toStoreSlug(s.slug) === lowerSlug
    ) || null
  );
};

// @desc    Get all active banners (Public - for Homepage Hero Carousel)
// @route   GET /api/banners
// @access  Public
exports.getActiveBanners = async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(200).json({ success: true, count: 0, banners: [] });
    }

    const banners = await Banner.find({ isActive: true, ...PLATFORM_BANNER_FILTER })
      .sort({ order: 1, createdAt: -1 })
      .lean();
    res.status(200).json({
      success: true,
      count: banners.length,
      banners,
    });
  } catch (error) {
    console.error('[Banner Controller Error - getActiveBanners]:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch active banners: ' + error.message,
    });
  }
};

// @desc    Get active hero carousel banners for a specific public vendor store
// @route   GET /api/banners/store/:storeIdOrSlug
// @access  Public
exports.getStoreBanners = async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(200).json({ success: true, count: 0, banners: [] });
    }

    const store = await resolvePublicStore(req.params.storeIdOrSlug);
    if (!store) {
      return res.status(200).json({ success: true, count: 0, banners: [] });
    }

    const banners = await Banner.find({
      isActive: true,
      $or: [{ store: store._id }, { vendor: store.vendor }],
    })
      .sort({ order: 1, createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      count: banners.length,
      banners,
    });
  } catch (error) {
    console.error('[Banner Controller Error - getStoreBanners]:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch store banners: ' + error.message,
    });
  }
};

// @desc    Get all homepage banners for admin management (includes inactive)
// @route   GET /api/banners/admin
// @access  Private (Admin)
exports.getAllBannersAdmin = async (req, res) => {
  try {
    const banners = await Banner.find(PLATFORM_BANNER_FILTER).sort({ order: 1, createdAt: -1 });
    res.status(200).json({
      success: true,
      count: banners.length,
      banners,
    });
  } catch (error) {
    console.error('[Banner Controller Error - getAllBannersAdmin]:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch banners: ' + error.message,
    });
  }
};

// @desc    Upload image to AWS S3 and create new Hero Banner
// @route   POST /api/banners
// @access  Private (Admin)
exports.createBanner = async (req, res) => {
  try {
    let imageUrl = req.body.imageUrl || '';
    let s3Key = '';

    // If an image file was uploaded via multer, send it to AWS S3
    if (req.file) {
      console.log(`[Banner Upload] Uploading banner image to S3: ${req.file.originalname} (${req.file.size} bytes)`);
      const uploadResult = await uploadToS3(
        req.file.buffer,
        'hero_banners',
        req.file.originalname,
        req.file.mimetype
      );
      imageUrl = uploadResult.secure_url;
      s3Key = uploadResult.key || '';
    }

    if (!imageUrl) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a banner image file or an image URL',
      });
    }

    const {
      title = '',
      subtitle = '',
      badge = '',
      link = '/products',
      ctaText = 'Shop Now',
      order = 0,
      isActive = true,
      theme = 'gold',
    } = req.body;

    const banner = await Banner.create({
      title,
      subtitle,
      badge,
      imageUrl,
      s3Key,
      link: link || '/products',
      ctaText: ctaText || 'Shop Now',
      order: Number(order) || 0,
      isActive: isActive === 'true' || isActive === true,
      theme: theme || 'gold',
    });

    res.status(201).json({
      success: true,
      message: 'Hero carousel banner created and saved to AWS S3 successfully',
      banner,
    });
  } catch (error) {
    console.error('[Banner Controller Error - createBanner]:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create hero banner: ' + error.message,
    });
  }
};

// @desc    Update existing banner (optionally replace image on AWS S3)
// @route   PUT /api/banners/:id
// @access  Private (Admin)
exports.updateBanner = async (req, res) => {
  try {
    const banner = await Banner.findById(req.params.id);
    if (!banner) {
      return res.status(404).json({
        success: false,
        message: 'Banner slide not found',
      });
    }

    // Check if new image file was uploaded
    if (req.file) {
      console.log(`[Banner Upload] Replacing banner image in S3: ${req.file.originalname}`);
      const existingKey = banner.s3Key || banner.cloudinaryId;
      if (existingKey) {
        await deleteFromS3(existingKey);
      }
      const uploadResult = await uploadToS3(
        req.file.buffer,
        'hero_banners',
        req.file.originalname,
        req.file.mimetype
      );
      banner.imageUrl = uploadResult.secure_url;
      banner.s3Key = uploadResult.key || '';
    } else if (req.body.imageUrl && req.body.imageUrl !== banner.imageUrl) {
      banner.imageUrl = req.body.imageUrl;
    }

    if (req.body.title !== undefined) banner.title = req.body.title;
    if (req.body.subtitle !== undefined) banner.subtitle = req.body.subtitle;
    if (req.body.badge !== undefined) banner.badge = req.body.badge;
    if (req.body.link !== undefined) banner.link = req.body.link;
    if (req.body.ctaText !== undefined) banner.ctaText = req.body.ctaText;
    if (req.body.order !== undefined) banner.order = Number(req.body.order);
    if (req.body.isActive !== undefined) banner.isActive = req.body.isActive === 'true' || req.body.isActive === true;
    if (req.body.theme !== undefined) banner.theme = req.body.theme;

    await banner.save();

    res.status(200).json({
      success: true,
      message: 'Banner updated successfully',
      banner,
    });
  } catch (error) {
    console.error('[Banner Controller Error - updateBanner]:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update banner: ' + error.message,
    });
  }
};

// @desc    Toggle active state of a banner
// @route   PATCH /api/banners/:id/toggle
// @access  Private (Admin)
exports.toggleBannerActive = async (req, res) => {
  try {
    const banner = await Banner.findById(req.params.id);
    if (!banner) {
      return res.status(404).json({
        success: false,
        message: 'Banner slide not found',
      });
    }

    banner.isActive = !banner.isActive;
    await banner.save();

    res.status(200).json({
      success: true,
      message: `Banner is now ${banner.isActive ? 'Active (Visible on Homepage)' : 'Inactive'}`,
      banner,
    });
  } catch (error) {
    console.error('[Banner Controller Error - toggleBannerActive]:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to toggle banner status: ' + error.message,
    });
  }
};

// @desc    Delete a banner and remove its file from AWS S3
// @route   DELETE /api/banners/:id
// @access  Private (Admin)
exports.deleteBanner = async (req, res) => {
  try {
    const banner = await Banner.findById(req.params.id);
    if (!banner) {
      return res.status(404).json({
        success: false,
        message: 'Banner slide not found',
      });
    }

    // Clean up asset from S3
    const existingKey = banner.s3Key || banner.cloudinaryId;
    if (existingKey) {
      await deleteFromS3(existingKey);
    }

    await Banner.findByIdAndDelete(req.params.id);

    res.status(200).json({
      success: true,
      message: 'Banner deleted and removed from AWS S3 successfully',
    });
  } catch (error) {
    console.error('[Banner Controller Error - deleteBanner]:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete banner: ' + error.message,
    });
  }
};

const findOwnedVendorBanner = async (bannerId, user) => {
  const banner = await Banner.findById(bannerId);
  if (!banner) return { errorStatus: 404, errorMsg: 'Banner slide not found' };
  const isOwner = banner.vendor && banner.vendor.toString() === user._id.toString();
  if (!isOwner && user.role !== 'admin') {
    return { errorStatus: 403, errorMsg: 'Not authorized to modify this store banner' };
  }
  return { banner };
};

// @desc    Get current vendor's own hero carousel banners
// @route   GET /api/banners/vendor/mine
// @access  Private (Vendor)
exports.getVendorBanners = async (req, res) => {
  try {
    const storeFilter = req.user.store
      ? { $or: [{ vendor: req.user._id }, { _id: req.user.store }] }
      : { vendor: req.user._id };
    const store = await Store.findOne(storeFilter).select('_id storeName slug banner logo category');
    const banners = await Banner.find({
      $or: [
        { vendor: req.user._id },
        ...(store?._id ? [{ store: store._id }] : []),
      ],
    }).sort({ order: 1, createdAt: -1 });

    res.status(200).json({
      success: true,
      count: banners.length,
      banners,
      store,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to load vendor banners: ' + error.message });
  }
};

// @desc    Create a vendor store hero carousel banner (uploaded to S3)
// @route   POST /api/banners/vendor
// @access  Private (Vendor)
exports.createVendorBanner = async (req, res) => {
  try {
    const storeFilter = req.user.store
      ? { $or: [{ vendor: req.user._id }, { _id: req.user.store }] }
      : { vendor: req.user._id };
    const store = await Store.findOne(storeFilter).select('_id storeName slug');
    if (!store) {
      return res.status(404).json({ success: false, message: 'Merchant store not found' });
    }

    let imageUrl = req.body.imageUrl || '';
    let s3Key = '';

    if (req.file) {
      const uploadResult = await uploadToS3(
        req.file.buffer,
        `vendor_banners/${req.user._id}`,
        req.file.originalname,
        req.file.mimetype
      );
      imageUrl = uploadResult.secure_url;
      s3Key = uploadResult.key || '';
    }

    if (!imageUrl) {
      return res.status(400).json({
        success: false,
        message: 'Please upload a banner image file',
      });
    }

    const {
      title = '',
      subtitle = '',
      link = '#store-products',
      order = 0,
      isActive = true,
      theme = 'gold',
    } = req.body;

    const banner = await Banner.create({
      vendor: req.user._id,
      store: store._id,
      title,
      subtitle,
      badge: '',
      imageUrl,
      s3Key,
      link: link || '#store-products',
      ctaText: 'View Store',
      order: Number(order) || 0,
      isActive: isActive === 'true' || isActive === true,
      theme: theme || 'gold',
    });

    res.status(201).json({
      success: true,
      message: 'Store carousel banner uploaded to AWS S3!',
      banner,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to create vendor banner: ' + error.message });
  }
};

// @desc    Update vendor store hero carousel banner
// @route   PUT /api/banners/vendor/:id
// @access  Private (Vendor)
exports.updateVendorBanner = async (req, res) => {
  try {
    const { banner, errorStatus, errorMsg } = await findOwnedVendorBanner(req.params.id, req.user);
    if (errorMsg) return res.status(errorStatus).json({ success: false, message: errorMsg });

    if (req.file) {
      const existingKey = banner.s3Key || banner.cloudinaryId;
      if (existingKey) await deleteFromS3(existingKey);

      const uploadResult = await uploadToS3(
        req.file.buffer,
        `vendor_banners/${req.user._id}`,
        req.file.originalname,
        req.file.mimetype
      );
      banner.imageUrl = uploadResult.secure_url;
      banner.s3Key = uploadResult.key || '';
    } else if (req.body.imageUrl && req.body.imageUrl !== banner.imageUrl) {
      banner.imageUrl = req.body.imageUrl;
    }

    if (req.body.title !== undefined) banner.title = req.body.title;
    if (req.body.subtitle !== undefined) banner.subtitle = req.body.subtitle;
    if (req.body.link !== undefined) banner.link = req.body.link || '#store-products';
    if (req.body.order !== undefined) banner.order = Number(req.body.order);
    if (req.body.isActive !== undefined) banner.isActive = req.body.isActive === 'true' || req.body.isActive === true;
    if (req.body.theme !== undefined) banner.theme = req.body.theme;

    await banner.save();
    res.status(200).json({ success: true, message: 'Store banner updated!', banner });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to update vendor banner: ' + error.message });
  }
};

// @desc    Toggle vendor store banner active status
// @route   PATCH /api/banners/vendor/:id/toggle
// @access  Private (Vendor)
exports.toggleVendorBannerActive = async (req, res) => {
  try {
    const { banner, errorStatus, errorMsg } = await findOwnedVendorBanner(req.params.id, req.user);
    if (errorMsg) return res.status(errorStatus).json({ success: false, message: errorMsg });

    banner.isActive = !banner.isActive;
    await banner.save();

    res.status(200).json({
      success: true,
      message: `Store banner is now ${banner.isActive ? 'Active' : 'Hidden'}`,
      banner,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to toggle banner: ' + error.message });
  }
};

// @desc    Delete vendor store banner
// @route   DELETE /api/banners/vendor/:id
// @access  Private (Vendor)
exports.deleteVendorBanner = async (req, res) => {
  try {
    const { banner, errorStatus, errorMsg } = await findOwnedVendorBanner(req.params.id, req.user);
    if (errorMsg) return res.status(errorStatus).json({ success: false, message: errorMsg });

    const existingKey = banner.s3Key || banner.cloudinaryId;
    if (existingKey) await deleteFromS3(existingKey);

    await Banner.findByIdAndDelete(banner._id);
    res.status(200).json({ success: true, message: 'Store banner deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to delete vendor banner: ' + error.message });
  }
};

