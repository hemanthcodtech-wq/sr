const mongoose = require('mongoose');
const Product = require('../models/Product');
const Store = require('../models/Store');
const { uploadToS3 } = require('../config/s3');
const { mockProducts, mockStores } = require('../config/mockStore');
const { scrapeProductUrl, getSourcingTemplates } = require('../utils/urlScraper');

// Cache admin user IDs for 5 minutes to avoid querying User collection on every vendorType='vendor' request
let cachedAdminIds = null;
let cachedAdminIdsExpires = 0;
const getCachedAdminIds = async () => {
  const now = Date.now();
  if (cachedAdminIds && now < cachedAdminIdsExpires) {
    return cachedAdminIds;
  }
  const adminUsers = await mongoose.model('User').find({ role: 'admin' }).select('_id').lean();
  cachedAdminIds = adminUsers.map((a) => a._id);
  cachedAdminIdsExpires = now + 5 * 60 * 1000;
  return cachedAdminIds;
};

// @desc    Extract product details from external link (Amazon, Flipkart, Meesho, DeoDap)
// @route   POST /api/products/scrape-preview
// @access  Private (Admin / Vendor)
exports.scrapeProductPreview = async (req, res, next) => {
  try {
    const { url } = req.body;
    if (!url) {
      return res.status(400).json({ success: false, message: 'URL is required' });
    }

    const scraped = await scrapeProductUrl(url);
    res.status(200).json({
      success: true,
      data: scraped,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get curated sourcing templates for 1-click test listing
// @route   GET /api/products/sourcing-templates
// @access  Private (Admin / Vendor)
exports.getSourcingTemplatesController = (req, res) => {
  res.status(200).json({
    success: true,
    templates: getSourcingTemplates(),
  });
};

// @desc    Get all products with filtering, search, and sorting
// @route   GET /api/products
// @access  Public
exports.getProducts = async (req, res, next) => {
  try {
    const { keyword, category, minPrice, maxPrice, sort, page = 1, limit = 20, featured, sourcePlatform, vendorType } = req.query;

    // Use MockStore if MongoDB is offline
    if (mongoose.connection.readyState !== 1) {
      let filtered = [...mockProducts];

      if (sourcePlatform) {
        filtered = filtered.filter((p) => p.sourcePlatform === sourcePlatform);
      }

      if (keyword) {
        const kw = keyword.toLowerCase();
        filtered = filtered.filter(
          (p) =>
            p.title.toLowerCase().includes(kw) ||
            p.description.toLowerCase().includes(kw) ||
            p.category.toLowerCase().includes(kw)
        );
      }

      if (category && category !== 'All') {
        filtered = filtered.filter((p) => p.category.toLowerCase() === category.toLowerCase());
      }

      if (minPrice) {
        filtered = filtered.filter((p) => (p.discountPrice || p.price) >= Number(minPrice));
      }
      if (maxPrice) {
        filtered = filtered.filter((p) => (p.discountPrice || p.price) <= Number(maxPrice));
      }

      if (sort === 'price-asc') filtered.sort((a, b) => (a.discountPrice || a.price) - (b.discountPrice || b.price));
      else if (sort === 'price-desc') filtered.sort((a, b) => (b.discountPrice || b.price) - (a.discountPrice || a.price));
      else if (sort === 'rating') filtered.sort((a, b) => (b.rating || 0) - (a.rating || 0));

      const total = filtered.length;
      const skip = (Number(page) - 1) * Number(limit);
      const paginated = filtered.slice(skip, skip + Number(limit));

      return res.status(200).json({
        success: true,
        count: paginated.length,
        total,
        pages: Math.ceil(total / Number(limit)),
        currentPage: Number(page),
        products: paginated,
      });
    }

    const query = {};

    // Source platform filter (e.g. 'deodap', 'in_house', etc.)
    if (sourcePlatform) {
      query.sourcePlatform = sourcePlatform;
    }

    if (keyword) {
      query.$or = [
        { title: { $regex: keyword, $options: 'i' } },
        { description: { $regex: keyword, $options: 'i' } },
        { sku: { $regex: keyword, $options: 'i' } },
        { tags: { $in: [new RegExp(keyword, 'i')] } },
      ];
    }

    if (category && category !== 'All') {
      if (['fashion', 'clothing'].includes(category.toLowerCase())) {
        query.category = { $in: ['Fashion', 'Clothing'] };
      } else {
        query.category = { $regex: new RegExp(`^${category}$`, 'i') };
      }
    }

    if (featured === 'true') {
      query.isFeatured = true;
    }

    if (minPrice || maxPrice) {
      query.price = {};
      if (minPrice) query.price.$gte = Number(minPrice);
      if (maxPrice) query.price.$lte = Number(maxPrice);
    }

    // Specific vendor type filter:
    // 'vendor': products uploaded by independent vendors (non-admin)
    // 'dropship' or 'admin': products managed directly by admin (e.g. DeoDap dropship catalog)
    if (vendorType === 'vendor') {
      const adminIds = await getCachedAdminIds();
      query.vendor = { $nin: adminIds };
      query.sourcePlatform = { $ne: 'deodap' };
    } else if (vendorType === 'dropship') {
      query.sourcePlatform = 'deodap';
    }

    let sortOption = { createdAt: -1, _id: -1 };
    if (sort === 'price-asc') sortOption = { price: 1, _id: 1 };
    else if (sort === 'price-desc') sortOption = { price: -1, _id: -1 };
    else if (sort === 'rating') sortOption = { rating: -1, _id: -1 };
    else if (sort === 'stock-asc') sortOption = { stock: 1, _id: 1 };
    else if (sort === 'stock-desc') sortOption = { stock: -1, _id: -1 };

    const safePage = Math.max(Number(page) || 1, 1);
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const skip = (safePage - 1) * safeLimit;

    const [products, total] = await Promise.all([
      Product.find(query)
        .select('-csvData -seoDescription')
        .populate('store', 'storeName slug logo rating numReviews')
        .populate('vendor', 'name role')
        .sort(sortOption)
        .skip(skip)
        .limit(safeLimit)
        .lean(),
      Product.countDocuments(query),
    ]);

    res.status(200).json({
      success: true,
      count: products.length,
      total,
      pages: Math.ceil(total / safeLimit),
      currentPage: safePage,
      products,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get single product details
// @route   GET /api/products/:id
// @access  Public
exports.getProductById = async (req, res, next) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      const product = mockProducts.find((p) => p._id === req.params.id);
      if (!product) {
        return res.status(404).json({ success: false, message: 'Product not found' });
      }
      return res.status(200).json({ success: true, product });
    }

    const product = await Product.findById(req.params.id)
      .select('-csvData')
      .populate('store', 'storeName slug logo banner description phone email rating numReviews')
      .populate('vendor', 'name email')
      .lean();

    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    res.status(200).json({
      success: true,
      product,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get vendor's own products
// @route   GET /api/products/vendor/mine
// @access  Private (Vendor)
exports.getVendorProducts = async (req, res, next) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(200).json({
        success: true,
        count: mockProducts.length,
        products: mockProducts,
      });
    }

    const products = await Product.find({ vendor: req.user._id })
      .select('-csvData')
      .populate('store', 'storeName')
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      count: products.length,
      products,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Create new product
// @route   POST /api/products
// @access  Private (Vendor / Admin)
exports.createProduct = async (req, res, next) => {
  try {

    const {
      title,
      description,
      price,
      discountPrice,
      category,
      stock,
      images,
      tags,
      isFeatured,
      sourcePlatform,
      sourceUrl,
      sourcePrice,
    } = req.body;

    const sellingPrice = Number(price);
    const costPrice = Number(sourcePrice) || 0;
    const computedProfitMargin = costPrice > 0 ? Math.max(0, sellingPrice - costPrice) : 0;
    const isDropship = ['amazon', 'flipkart', 'meesho', 'deodap', 'other'].includes(sourcePlatform);

    if (mongoose.connection.readyState !== 1) {
      const newProduct = {
        _id: `prod_${Date.now()}`,
        title,
        description,
        price: sellingPrice,
        discountPrice: discountPrice ? Number(discountPrice) : 0,
        category,
        stock: Number(stock) || 10,
        images: Array.isArray(images) && images.length > 0 ? images : [
          'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=800&auto=format&fit=crop&q=80'
        ],
        tags: Array.isArray(tags) ? tags : [],
        isFeatured: !!isFeatured,
        rating: 5.0,
        numReviews: 1,
        sourcePlatform: sourcePlatform || 'in_house',
        sourceUrl: sourceUrl || '',
        sourcePrice: costPrice,
        profitMargin: computedProfitMargin,
        isDropshipped: isDropship,
        store: mockStores[0],
      };
      mockProducts.unshift(newProduct);
      return res.status(201).json({ success: true, product: newProduct });
    }

    let store = await Store.findOne({ vendor: req.user._id }).populate('activePlan');
    
    // If admin is creating the product and has no vendor store, assign to the flagship store
    if (!store && req.user.role === 'admin') {
      store = await Store.findOne({ status: 'active' });
      if (!store) {
        store = await Store.create({
          vendor: req.user._id,
          storeName: 'SR Marketplace',
          slug: 'sr-marketplace',
          logo: '/logo.png',
          banner: 'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?w=1600&auto=format&fit=crop&q=80',
          description: 'Official flagship store of SR Marketplace. Audited quality products with Pan-India express delivery and verified buyer protection.',
          category: 'Retail',
          status: 'active',
          enrollmentFeePaid: 999,
          planExpiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
        });
      }
    }

    if (!store) {
      return res.status(400).json({ success: false, message: 'You must have an active store to add products' });
    }

    // Only enforce plan expiry on non-admins
    if (req.user.role !== 'admin' && (!store.planExpiresAt || new Date(store.planExpiresAt) < new Date())) {
      return res.status(403).json({
        success: false,
        message: 'Your store subscription plan has expired. Please renew your plan to publish products.',
      });
    }

    const vendorPrefix = `VND${req.user._id.toString().slice(-6).toUpperCase()}`;
    const vendorProductCode = `${vendorPrefix}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

    const product = await Product.create({
      title,
      description,
      price: sellingPrice,
      discountPrice: discountPrice ? Number(discountPrice) : 0,
      category,
      stock: Number(stock) || 10,
      images: Array.isArray(images) && images.length > 0 ? images : [
        'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=800&auto=format&fit=crop&q=80'
      ],
      tags: Array.isArray(tags) ? tags : tags ? tags.split(',').map((t) => t.trim()) : [],
      isFeatured: !!isFeatured,
      sourcePlatform: sourcePlatform || 'in_house',
      sourceUrl: sourceUrl || '',
      sourcePrice: costPrice,
      profitMargin: computedProfitMargin,
      isDropshipped: isDropship,
      sourceType: 'vendor_own',
      fulfillmentType: 'vendor_self',
      isSourcedFromAdmin: false,
      vendorProductCode,
      vendor: req.user._id,
      store: store._id,
    });

    res.status(201).json({
      success: true,
      product,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Update product
// @route   PUT /api/products/:id
// @access  Private (Vendor / Admin)
exports.updateProduct = async (req, res, next) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      const idx = mockProducts.findIndex((p) => p._id === req.params.id);
      if (idx !== -1) {
        mockProducts[idx] = { ...mockProducts[idx], ...req.body };
        return res.status(200).json({ success: true, product: mockProducts[idx] });
      }
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    let product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    // Protection rule: If product is sourced from Admin Catalog and caller is not admin,
    // lock fixed price & fulfillment type (cannot be modified by vendor)
    const updateData = { ...req.body };
    if ((product.sourceType === 'admin_catalog' || product.isSourcedFromAdmin) && req.user.role !== 'admin') {
      delete updateData.price;
      delete updateData.discountPrice;
      delete updateData.fulfillmentType;
      delete updateData.sourceType;
      delete updateData.sourceAdminProduct;
      delete updateData.vendorProductCode;
    }

    product = await Product.findByIdAndUpdate(req.params.id, updateData, {
      new: true,
      runValidators: true,
    });

    res.status(200).json({
      success: true,
      product,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Delete product
// @route   DELETE /api/products/:id
// @access  Private (Vendor / Admin)
exports.deleteProduct = async (req, res, next) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      const idx = mockProducts.findIndex((p) => p._id === req.params.id);
      if (idx !== -1) {
        mockProducts.splice(idx, 1);
        return res.status(200).json({ success: true, message: 'Product deleted' });
      }
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    await Product.findByIdAndDelete(req.params.id);

    res.status(200).json({
      success: true,
      message: 'Product deleted successfully',
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get all distinct categories
// @route   GET /api/products/categories
// @access  Public
exports.getCategories = async (req, res, next) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      const cats = Array.from(new Set(mockProducts.map((p) => p.category)));
      return res.status(200).json({ success: true, categories: cats });
    }

    const categories = await Product.distinct('category');
    res.status(200).json({
      success: true,
      categories: categories.filter(Boolean),
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Upload single product image to AWS S3
// @route   POST /api/products/upload-image
// @access  Private (Vendor / Admin)
exports.uploadProductImage = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Please provide an image file' });
    }

    try {
      const result = await uploadToS3(
        req.file.buffer,
        'multivendor_products',
        req.file.originalname,
        req.file.mimetype
      );
      return res.status(200).json({
        success: true,
        url: result.secure_url,
        key: result.key,
        downloadUrl: `/api/files/download?key=${encodeURIComponent(result.key)}`,
      });
    } catch (err) {
      console.warn('[S3 product upload fallback]', err.message);
      const dataUri = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
      return res.status(200).json({
        success: true,
        url: dataUri,
      });
    }
  } catch (err) {
    next(err);
  }
};

// @desc    Upload multiple product images to AWS S3
// @route   POST /api/products/upload-images
// @access  Private (Vendor / Admin)
exports.uploadProductImages = async (req, res, next) => {
  try {
    const files = req.files || (req.file ? [req.file] : []);
    if (!files || files.length === 0) {
      return res.status(400).json({ success: false, message: 'Please provide one or more product images' });
    }

    const uploadPromises = files.map(async (file) => {
      try {
        const result = await uploadToS3(
          file.buffer,
          'multivendor_products',
          file.originalname,
          file.mimetype
        );
        return result.secure_url;
      } catch (err) {
        console.warn(`[S3 fallback for ${file.originalname}]`, err.message);
        return `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
      }
    });

    const urls = await Promise.all(uploadPromises);

    res.status(200).json({
      success: true,
      urls,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get detailed sales report and orders analytics for a single product
// @route   GET /api/products/:id/analytics
// @access  Private (Admin / Vendor)
exports.getProductAnalytics = async (req, res, next) => {
  try {
    const { id } = req.params;
    const Order = require('../models/Order');

    if (mongoose.connection.readyState !== 1) {
      return res.status(200).json({
        success: true,
        product: { _id: id, title: 'Product Preview' },
        analytics: {
          totalOrders: 0,
          totalUnitsSold: 0,
          totalRevenue: 0,
          totalProfit: 0,
          recentOrders: [],
        },
      });
    }

    const product = await Product.findById(id).populate('store', 'storeName slug logo');
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    // Find all orders that contain this product
    const orders = await Order.find({ 'items.product': id })
      .populate('customer', 'name email phone avatar')
      .sort({ createdAt: -1 });

    let totalUnitsSold = 0;
    let totalRevenue = 0;
    let totalProfit = 0;
    const orderReports = [];

    for (const ord of orders) {
      const matchedItems = ord.items.filter(
        (it) => it.product && it.product.toString() === id.toString()
      );

      for (const item of matchedItems) {
        const itemRevenue = (item.price || 0) * (item.quantity || 1);
        const itemCost = (item.sourcePrice || product.costPrice || 0) * (item.quantity || 1);
        const itemProfit = Math.max(0, itemRevenue - itemCost);

        totalUnitsSold += item.quantity || 1;
        totalRevenue += itemRevenue;
        totalProfit += itemProfit;

        orderReports.push({
          orderId: ord._id,
          invoiceNumber: ord.invoiceNumber || `ORD-${ord._id.toString().slice(-6).toUpperCase()}`,
          orderDate: ord.createdAt,
          paymentStatus: ord.paymentStatus,
          deliveryStatus: item.deliveryStatus || 'Processing',
          quantity: item.quantity,
          unitSellingPrice: item.price,
          unitCostPrice: item.sourcePrice || product.costPrice || 0,
          itemRevenue,
          itemProfit,
          customer: {
            name: ord.customer?.name || ord.shippingAddress?.fullName || 'Anonymous Customer',
            email: ord.customer?.email || 'N/A',
            phone: ord.customer?.phone || ord.shippingAddress?.phone || 'N/A',
            city: ord.shippingAddress?.city || 'N/A',
            state: ord.shippingAddress?.state || 'N/A',
          },
        });
      }
    }

    res.status(200).json({
      success: true,
      product: {
        _id: product._id,
        title: product.title,
        price: product.price,
        sellingPrice: product.sellingPrice || product.price,
        costPrice: product.costPrice || product.sourcePrice || 0,
        profitMargin: product.profitMargin || 0,
        stock: product.stock,
        category: product.category,
        sku: product.sku,
        images: product.images,
        deliveryChargeIncluded: product.deliveryChargeIncluded || 0,
        vendorName: product.vendorName,
        store: product.store,
      },
      analytics: {
        totalOrders: orders.length,
        totalUnitsSold,
        totalRevenue,
        totalProfit,
        recentOrders: orderReports,
      },
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Submit a review / rating for a product
// @route   POST /api/products/:id/reviews
// @access  Private / Public
exports.addProductReview = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { rating, comment, name, city } = req.body;

    if (!rating || !comment) {
      return res.status(400).json({ success: false, message: 'Rating (1-5) and review comment are required' });
    }

    const product = await Product.findById(id);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    const reviewerName = req.user?.name || name || 'Verified Customer';
    const reviewerCity = city || req.user?.city || 'India';

    const reviewObj = {
      user: req.user?._id || null,
      name: reviewerName,
      rating: Number(rating),
      comment: comment.trim(),
      city: reviewerCity,
      isVerifiedPurchase: true,
      createdAt: new Date(),
    };

    if (!Array.isArray(product.reviews)) {
      product.reviews = [];
    }

    product.reviews.unshift(reviewObj);

    // Update aggregate rating & numReviews
    const totalStars = product.reviews.reduce((sum, r) => sum + (r.rating || 5), 0);
    product.rating = Number((totalStars / product.reviews.length).toFixed(1));
    product.numReviews = product.reviews.length;

    await product.save();

    res.status(201).json({
      success: true,
      message: 'Review submitted successfully!',
      review: reviewObj,
      rating: product.rating,
      numReviews: product.numReviews,
      reviews: product.reviews,
    });
  } catch (err) {
    next(err);
  }
};
