const mongoose = require('mongoose');
const User = require('../models/User');
const Store = require('../models/Store');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Plan = require('../models/Plan');
const Subscription = require('../models/Subscription');
const Settlement = require('../models/Settlement');
const PlatformSetting = require('../models/PlatformSetting');
const WalletTransaction = require('../models/WalletTransaction');
const Notification = require('../models/Notification');
const { createNotification } = require('./notificationController');
const { buildPlanSnapshot, getEffectiveStorePlan } = require('../utils/planSnapshot');
const { distributeFiveLevelReferralCommission, REFERRAL_LEVEL_RATES } = require('../utils/referralCommission');
const {
  sendEmail,
  generateMembershipInvoiceHtml,
  getStoreApprovalEmailTemplate,
  getStoreActivatedEmailTemplate,
  getReferralRewardEmailTemplate,
} = require('../utils/sendEmail');
const {
  mockUsers,
  mockStores,
  mockProducts,
  mockOrders,
  mockSettlements,
  mockSettings,
  mockTransactions,
  mockNotifications,
} = require('../config/mockStore');

// Helper to credit 5-level referral commission upon store approval/activation (idempotent per store initial purchase)
const creditReferralBonusIfNeeded = async (store, setting) => {
  if (!store) return false;
  const purchaserUserId = store.vendor?._id || store.vendor;
  const effectivePlan = getEffectiveStorePlan(store);
  const planAmount = Number(store.enrollmentFeePaid || effectivePlan?.price || setting?.enrollmentFee || 0);
  const planTitle = effectivePlan?.title || 'Merchant Store Plan';

  if (!purchaserUserId || planAmount <= 0) return false;

  const result = await distributeFiveLevelReferralCommission({
    purchaserUserId,
    store,
    planAmount,
    planTitle,
    eventType: 'purchase',
    eventReferenceId: `store_init_${store._id}`,
  });

  if (result.distributedCount > 0) {
    return {
      rewarded: true,
      distributedCount: result.distributedCount,
      bonusAmount: result.totalDistributed,
    };
  }
  return false;
};

// @desc    Get Admin Dashboard KPI metrics
// @route   GET /api/admin/dashboard-stats
// @access  Private (Admin)
exports.getDashboardStats = async (req, res, next) => {
  try {
    const { dateFrom, dateTo } = req.query;
    const dateQuery = {};
    if (dateFrom) dateQuery.$gte = new Date(dateFrom);
    if (dateTo) {
      const toDate = new Date(dateTo);
      toDate.setHours(23, 59, 59, 999);
      dateQuery.$lte = toDate;
    }
    const orderFilter = Object.keys(dateQuery).length > 0 ? { createdAt: dateQuery } : {};



    const [
      totalCustomers,
      totalVendors,
      totalProducts,
      allOrders,
      allStores,
      subscriptions,
      pendingSettlements,
      lowStockProducts,
      setting,
    ] = await Promise.all([
      User.countDocuments({ role: 'customer' }),
      User.countDocuments({ role: 'vendor' }),
      Product.countDocuments(),
      Order.find(orderFilter)
        .populate('customer', 'name email avatar phone')
        .populate('items.product', 'title images price')
        .sort({ createdAt: -1 }),
      Store.find(),
      Subscription.find({ status: 'active' }),
      Settlement.find({ status: 'requested' }),
      Product.find().sort({ stock: 1 }).limit(5).populate('store', 'storeName logo'),
      PlatformSetting.findOne(),
    ]);

    const enrollmentFees = allStores.reduce((sum, s) => sum + (s.enrollmentFeePaid || 0), 0);
    const subFees = subscriptions.reduce((sum, s) => sum + (s.amountPaid || 0), 0);
    const planRevenue = enrollmentFees + subFees;

    const grossSales = allOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const commissionPercent = setting ? setting.commissionRatePercent : 10;
    const commissions = Math.round((grossSales * commissionPercent) / 100);
    const totalRevenue = grossSales + planRevenue;
    const netRevenue = grossSales > 0 ? grossSales - commissions : planRevenue;

    const pendingSettlementAmount = pendingSettlements.reduce((sum, s) => sum + (s.amount || 0), 0);

    // Fetch Admin User & Dropship Commission Ledger
    const adminUser = await User.findOne({ role: 'admin' });
    const adminWalletBalance = adminUser?.walletBalance || 0;

    const totalDropshipCommission = allOrders.reduce((sum, o) => {
      return sum + (o.items || []).reduce((iSum, item) => {
        return iSum + (item.isDropshipped ? (item.commissionEarned || item.profitMargin || 0) : 0);
      }, 0);
    }, 0);

    const dropshipOrdersCount = allOrders.filter((o) => (o.items || []).some((i) => i.isDropshipped)).length;

    const commissionTransactions = await WalletTransaction.find({ type: 'dropship_commission' })
      .sort({ createdAt: -1 })
      .limit(10);

    // Compute dynamic daily chart metrics
    const daysCount = 7;
    const chartData = [];
    const now = new Date();
    for (let i = daysCount - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      const dayOrders = allOrders.filter(
        (o) => new Date(o.createdAt).toISOString().split('T')[0] === dateStr
      );
      const daySales = dayOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
      const dayCommission = Math.round((daySales * commissionPercent) / 100);
      chartData.push({
        date: dateStr,
        label: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
        totalRevenue: daySales,
        netRevenue: daySales - dayCommission,
        commission: dayCommission,
        ordersCount: dayOrders.length,
      });
    }

    // Format recent orders
    const recentOrders = allOrders.slice(0, 10).map((o) => ({
      _id: o._id,
      id: o.invoiceNumber || `#${o._id.toString().slice(-8).toUpperCase()}`,
      customer: o.customer?.name || o.shippingAddress?.fullName || 'Customer',
      email: o.customer?.email || 'N/A',
      phone: o.shippingAddress?.phone || '',
      amount: o.totalAmount,
      payment: `${o.paymentMethod || 'Razorpay'} • ${o.paymentStatus === 'paid' ? 'Completed' : o.paymentStatus || 'Pending'}`,
      status: o.items?.[0]?.deliveryStatus || (o.paymentStatus === 'paid' ? 'Processing' : 'Pending'),
      paymentStatus: o.paymentStatus,
      date: new Date(o.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
      createdAt: o.createdAt,
    }));

    // Format inventory alerts
    const inventoryAlerts = lowStockProducts.map((p) => ({
      _id: p._id,
      title: p.title,
      price: p.price,
      stock: p.stock,
      category: p.category,
      storeName: p.store?.storeName || 'Merchant Store',
    }));

    res.status(200).json({
      success: true,
      stats: {
        totalCustomers,
        totalVendors,
        totalStores: allStores.length,
        totalProducts,
        totalOrders: allOrders.length,
        grossSales,
        totalRevenue,
        planRevenue,
        commissions,
        netRevenue,
        pendingSettlementAmount,
        pendingSettlementCount: pendingSettlements.length,
        referralBonusAmount: setting ? setting.referralBonusAmount : 500,
        commissionRatePercent: commissionPercent,
        adminWalletBalance,
        totalDropshipCommission,
        dropshipOrdersCount,
      },
      commissionTransactions,
      recentOrders,
      inventoryAlerts,
      chartData,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get all vendors with store and plan details
// @route   GET /api/admin/vendors
// @access  Private (Admin)
exports.getAllVendors = async (req, res, next) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      const vendors = mockUsers
        .filter((u) => u.role === 'vendor')
        .filter((u) => {
          const store = mockStores.find((s) => s.vendor === u._id || s.vendor?._id === u._id);
          return store && (
            (store.enrollmentFeePaid || 0) > 0 ||
            ['active', 'rejected', 'suspended', 'pending_admin_approval'].includes(store.status) ||
            store.adminCatalogAccess?.status === 'requested'
          );
        });
      return res.status(200).json({ success: true, count: vendors.length, vendors });
    }

    const excludedAdminEmail = (process.env.ADMIN_EMAIL || 'admin@amazon.com').trim().toLowerCase();
    const vendors = await User.find({ role: 'vendor', email: { $ne: excludedAdminEmail } })
      .populate({
        path: 'store',
        match: {
          storeName: { $nin: ['Official Flagship Store', 'SR Marketplace'] },
          $or: [
            { enrollmentFeePaid: { $gt: 0 } },
            { status: { $in: ['active', 'rejected', 'suspended', 'pending_admin_approval'] } },
            { 'adminCatalogAccess.status': 'requested' },
          ],
        },
        populate: { path: 'activePlan' },
      })
      .populate('referredBy', 'name email referralCode')
      .sort({ createdAt: -1 });

    // Only return actual vendors whose store is approved/enrolled and not admin
    const validVendors = vendors.filter((v) => v.store && v.role === 'vendor');

    res.status(200).json({
      success: true,
      count: validVendors.length,
      vendors: validVendors,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get All Merchant Applications for Admin Review
// @route   GET /api/admin/applications
// @access  Private (Admin)
exports.getMerchantApplications = async (req, res, next) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      // Exclude stores that haven't paid the enrollment fee yet unless pending or requested catalog
      const applications = mockStores
        .filter((s) => (s.enrollmentFeePaid || 0) > 0 || ['active', 'rejected', 'suspended', 'pending_admin_approval'].includes(s.status) || s.adminCatalogAccess?.status === 'requested')
        .map((s) => {
          const vendorUser = mockUsers.find((u) => u._id === s.vendor || u._id === s.vendor?._id);
          return {
            ...s,
            vendor: vendorUser || s.vendor,
          };
        });
      return res.status(200).json({
        success: true,
        count: applications.length,
        applications,
      });
    }

    // Live MongoDB: Only return applications of real vendors (never admin) where enrollment fee has been paid (or active/rejected/pending/catalog requested)
    // Find admin users to strictly exclude
    const adminUsers = await User.find({ role: 'admin' }).select('_id');
    const adminIds = adminUsers.map((a) => a._id);

    const applications = await Store.find({
      vendor: { $nin: adminIds },
      $or: [
        { enrollmentFeePaid: { $gt: 0 } },
        { status: { $in: ['active', 'rejected', 'suspended', 'pending_admin_approval'] } },
        { 'adminCatalogAccess.status': 'requested' },
      ],
    })
      .populate('vendor', 'name email phone avatar createdAt referralCode role')
      .populate('activePlan')
      .sort({ createdAt: -1 });

    // Filter out any potential admin stores
    const filteredApps = applications.filter((app) => app.vendor && app.vendor.role === 'vendor');

    res.status(200).json({
      success: true,
      count: filteredApps.length,
      applications: filteredApps,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get complete details of a specific vendor (Profile Pic, Order Values, Products, Wallet Amount, Settlements & Admin Transactions)
// @route   GET /api/admin/vendors/:storeId/full-details
// @access  Private (Admin)
exports.getVendorFullDetails = async (req, res, next) => {
  try {
    const { storeId } = req.params;

    let store = null;
    let vendorUser = null;

    if (mongoose.Types.ObjectId.isValid(storeId)) {
      store = await Store.findById(storeId).populate('activePlan');
    }
    if (!store) {
      store = await Store.findOne({
        $or: [
          { slug: storeId },
          { slug: storeId.toLowerCase() },
          { storeName: new RegExp(`^${storeId.replace(/[-_]/g, ' ')}$`, 'i') },
          { storeName: new RegExp(`^${storeId}$`, 'i') },
        ],
      }).populate('activePlan');
    }

    if (!store && mongoose.Types.ObjectId.isValid(storeId)) {
      // Try finding by vendor user ID
      vendorUser = await User.findById(storeId);
      if (vendorUser && vendorUser.store) {
        store = await Store.findById(vendorUser.store).populate('activePlan');
      }
    }

    if (!store && !vendorUser) {
      return res.status(404).json({ success: false, message: 'Vendor store not found' });
    }

    if (!vendorUser && store?.vendor) {
      vendorUser = await User.findById(store.vendor);
    }

    const vendorUserId = vendorUser?._id;
    const storeObjId = store?._id;

    // Fetch Products belonging to this vendor/store
    const products = await Product.find({
      $or: [
        { store: storeObjId },
        { vendor: vendorUserId },
      ],
    }).sort({ createdAt: -1 });

    // Fetch Orders containing products from this vendor/store
    const orders = await Order.find({
      $or: [
        { 'items.store': storeObjId },
        { 'items.vendor': vendorUserId },
      ],
    }).sort({ createdAt: -1 });

    // Calculate total order value and store sales share
    let totalSalesValue = 0;
    const vendorOrdersSummary = orders.map((o) => {
      const vendorItems = o.items.filter(
        (i) => (i.store && i.store.toString() === storeObjId?.toString()) ||
               (i.vendor && i.vendor.toString() === vendorUserId?.toString())
      );
      const orderShare = vendorItems.reduce((sum, item) => sum + (item.price * item.quantity), 0);
      totalSalesValue += orderShare;

      return {
        _id: o._id,
        invoiceNumber: o.invoiceNumber,
        createdAt: o.createdAt,
        totalAmount: o.totalAmount,
        orderShare,
        paymentStatus: o.paymentStatus,
        paymentMethod: o.paymentMethod,
        itemsCount: vendorItems.length,
        items: vendorItems,
        customerName: o.shippingAddress?.fullName || 'Customer',
        customerCity: o.shippingAddress?.city || '',
      };
    });

    // Fetch Settlements (admin payouts / transfers made to this vendor)
    const settlements = await Settlement.find({
      $or: [
        { store: storeObjId },
        { vendor: vendorUserId },
      ],
    }).sort({ createdAt: -1 });

    // Fetch Wallet Transactions ledger
    const transactions = await WalletTransaction.find({
      vendor: vendorUserId,
    }).sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      store,
      vendor: vendorUser,
      walletBalance: vendorUser?.walletBalance || 0,
      profilePic: vendorUser?.avatar || store?.logo || '',
      productsCount: products.length,
      products,
      ordersCount: orders.length,
      totalSalesValue,
      orders: vendorOrdersSummary,
      settlements,
      transactions,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Admin Review & Approve/Reject Merchant Application
// @route   PUT /api/admin/applications/:storeId/review
// @access  Private (Admin)
exports.reviewMerchantApplication = async (req, res, next) => {
  try {
    const { action, notes } = req.body; // action: 'approve' | 'approve_and_activate' | 'reject'
    const settings =
      mongoose.connection.readyState === 1
        ? (await PlatformSetting.findOne()) || mockSettings
        : mockSettings;
    const enrollmentFee = settings.enrollmentFee || 999;
    const planDurationDays = settings.planDurationDays || 365;

    if (!['approve', 'approve_and_activate', 'reject'].includes(action)) {
      return res.status(400).json({ success: false, message: 'Invalid action. Must be approve, approve_and_activate, or reject.' });
    }

    if (mongoose.connection.readyState !== 1) {
      const store = mockStores.find((s) => s._id === req.params.storeId);
      if (!store) {
        return res.status(404).json({ success: false, message: 'Store application not found' });
      }

      const isDirectActivate = action === 'approve_and_activate';
      const isAlreadyPaid = (store.enrollmentFeePaid || 0) > 0 || isDirectActivate;
      const isApproveAction = action === 'approve' || isDirectActivate;
      const newStatus = isApproveAction
        ? (isAlreadyPaid ? 'active' : 'approved_pending_payment')
        : 'rejected';

      store.status = newStatus;
      store.adminNotes = notes || (isApproveAction
        ? (isAlreadyPaid
          ? 'KYC documents and payment verified! Store is active.'
          : `Store registration and KYC verified. Approved to pay enrollment fee of ₹${enrollmentFee}.`)
        : 'Document proofs could not be verified.');
      store.approvedAt = isApproveAction ? new Date() : null;
      store.approvalEmailSent = isApproveAction;

      let referralRewarded = false;
      if (isApproveAction && isAlreadyPaid) {
        const effectiveDuration = (store.activePlan && store.activePlan.durationDays) || planDurationDays;
        const planExpiresAt = new Date();
        planExpiresAt.setDate(planExpiresAt.getDate() + effectiveDuration);
        store.planExpiresAt = planExpiresAt;
        const refResult = await creditReferralBonusIfNeeded(store, settings);
        referralRewarded = !!refResult?.rewarded;
      }

      return res.status(200).json({
        success: true,
        message: isApproveAction
          ? (isAlreadyPaid
            ? 'Store approved & activated! Vendor dashboard and public storefront are live.'
            : `Store approved! Notification email sent to vendor to pay platform enrollment fee.`)
          : 'Store registration application rejected.',
        store,
        referralRewarded,
      });
    }

    // Live MongoDB Branch
    const store = await Store.findById(req.params.storeId)
      .populate('vendor', 'name email phone')
      .populate('activePlan');
    if (!store) {
      return res.status(404).json({ success: false, message: 'Store application not found' });
    }

    const effectivePlan = getEffectiveStorePlan(store);
    const effectiveFee = (effectivePlan && effectivePlan.price) || enrollmentFee;
    const effectiveDuration = (effectivePlan && effectivePlan.durationDays) || planDurationDays;

    const isDirectActivate = action === 'approve_and_activate';
    const isAlreadyPaid = (store.enrollmentFeePaid || 0) > 0 || isDirectActivate;
    const isApproveAction = action === 'approve' || isDirectActivate;

    const newStatus = isApproveAction
      ? (isAlreadyPaid ? 'active' : 'approved_pending_payment')
      : 'rejected';

    store.status = newStatus;
    if (isDirectActivate && !store.enrollmentFeePaid) {
      store.enrollmentFeePaid = effectiveFee;
    }

    store.adminNotes = notes || (isApproveAction
      ? (isAlreadyPaid
        ? 'Congratulations! Your store registration, KYC proofs, and access have been approved by admin. Your store is now live!'
        : `Congratulations! Your store registration and KYC documents are approved. Please pay the platform enrollment fee of ₹${effectiveFee} to activate your store.`)
      : 'Application could not be approved at this time. Please check your submitted KYC document proofs.');
    store.approvedAt = isApproveAction ? new Date() : null;
    store.approvalEmailSent = isApproveAction;

    let referralRewarded = false;
    if (isApproveAction) {
      if (isAlreadyPaid) {
        const planExpiresAt = new Date();
        planExpiresAt.setDate(planExpiresAt.getDate() + effectiveDuration);
        store.planExpiresAt = planExpiresAt;

        if (effectivePlan && (!store.purchasedPlanSnapshot || !store.purchasedPlanSnapshot.title)) {
          store.purchasedPlanSnapshot = buildPlanSnapshot(
            effectivePlan,
            store.feePaidAt || new Date(),
            planExpiresAt
          );
        }

        // Activate any pending subscription
        await Subscription.findOneAndUpdate(
          { store: store._id },
          { status: 'active', startDate: new Date(), endDate: planExpiresAt },
          { sort: { createdAt: -1 } }
        );

        // Credit referral reward if referred
        const refResult = await creditReferralBonusIfNeeded(store, settings);
        referralRewarded = !!refResult?.rewarded;

        // Generate official Tax/Membership Invoice
        const invoiceNumber = store.membershipInvoice?.invoiceNumber || `INV-SR-PLAN-${Date.now().toString().slice(-6)}-${Math.floor(1000 + Math.random() * 9000)}`;
        const paymentId = store.paymentDetails?.razorpayPaymentId || `RZP_VERIFIED_${Date.now().toString().slice(-6)}`;
        const feePaid = store.enrollmentFeePaid || effectiveFee || 999;
        const planTitle = effectivePlan?.title || 'Merchant Store Enrollment Plan';

        store.membershipInvoice = {
          invoiceNumber,
          invoiceDate: new Date(),
          amount: feePaid,
          planTitle,
          paymentId,
        };

        const invoiceHtml = generateMembershipInvoiceHtml({
          invoiceNumber,
          invoiceDate: new Date(),
          vendorName: store.vendor?.name || 'Merchant',
          storeName: store.storeName,
          vendorEmail: store.email || store.vendor?.email,
          vendorPhone: store.phone,
          storeAddress: store.address,
          planTitle,
          planDurationDays: effectiveDuration,
          planExpiresAt,
          enrollmentFee: feePaid,
          paymentId,
        });

        // Dispatch Store Live Email with Invoice attached
        const vendorEmail = store.email || store.vendor?.email;
        if (vendorEmail) {
          try {
            await sendEmail({
              to: vendorEmail,
              subject: `🎉 Your Store "${store.storeName}" is Officially Live on SR Marketplace!`,
              text: `Congratulations! Your store ${store.storeName} is activated. Official Tax Invoice #${invoiceNumber} is attached.`,
              html: getStoreActivatedEmailTemplate({
                vendorName: store.vendor?.name || 'Merchant',
                storeName: store.storeName,
                planTitle,
                planDurationDays: effectiveDuration,
                planExpiresAt,
                enrollmentFee: feePaid,
                invoiceNumber,
                paymentId,
                dashboardLink: 'http://localhost:5173/vendor/dashboard',
                publicStoreLink: 'http://localhost:5173/stores',
              }),
              attachments: [
                {
                  filename: `Invoice-${invoiceNumber}.html`,
                  content: invoiceHtml,
                  contentType: 'text/html',
                },
              ],
            });
          } catch (mErr) {
            console.warn('[Store Activated Email Note]', mErr.message);
          }
        }
      } else {
        // Dispatch Store Approved - Pending Payment Email
        const vendorEmail = store.email || store.vendor?.email;
        if (vendorEmail) {
          try {
            await sendEmail({
              to: vendorEmail,
              subject: `✓ Store Approved! Pay ₹${effectiveFee} to Activate "${store.storeName}" on SR Marketplace`,
              text: `Your merchant KYC documents for ${store.storeName} are approved! Please pay the ₹${effectiveFee} enrollment fee to activate your store dashboard.`,
              html: getStoreApprovalEmailTemplate({
                vendorName: store.vendor?.name || 'Merchant',
                storeName: store.storeName,
                enrollmentFee: effectiveFee,
                planDurationDays: effectiveDuration,
                loginLink: 'http://localhost:5173/vendor/register',
              }),
            });
          } catch (mErr) {
            console.warn('[Store Approval Email Note]', mErr.message);
          }
        }
      }
    }

    await store.save();

    res.status(200).json({
      success: true,
      message: isApproveAction
        ? (isAlreadyPaid
          ? 'Store approved & activated! Vendor dashboard and storefront are live.'
          : `Store approved! Notification email sent to vendor to pay ₹${enrollmentFee} enrollment fee.`)
        : 'Store registration application rejected.',
      store,
      referralRewarded,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Update vendor store status (approved / active / suspended)
// @route   PUT /api/admin/vendors/:storeId/status
// @access  Private (Admin)
exports.updateVendorStatus = async (req, res, next) => {
  try {
    const { status, extendDays, planExpiresAt: newPlanExpiry } = req.body;
    const settings =
      mongoose.connection.readyState === 1
        ? (await PlatformSetting.findOne()) || mockSettings
        : mockSettings;
    const planDurationDays = settings.planDurationDays || 365;

    if (mongoose.connection.readyState !== 1) {
      const store = mockStores.find((s) => s._id === req.params.storeId);
      if (store) {
        if (status) store.status = status;
        if (extendDays) {
          const base = store.planExpiresAt && new Date(store.planExpiresAt) > new Date()
            ? new Date(store.planExpiresAt)
            : new Date();
          base.setDate(base.getDate() + Number(extendDays));
          store.planExpiresAt = base;
        } else if (newPlanExpiry) {
          store.planExpiresAt = new Date(newPlanExpiry);
        } else if (status === 'active' && (!store.planExpiresAt || new Date(store.planExpiresAt) <= new Date())) {
          const planExpiresAt = new Date();
          planExpiresAt.setDate(planExpiresAt.getDate() + planDurationDays);
          store.planExpiresAt = planExpiresAt;
          await creditReferralBonusIfNeeded(store, settings);
        }
        return res.status(200).json({ success: true, message: `Status updated successfully`, store });
      }
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    const store = await Store.findById(req.params.storeId).populate('vendor', 'name email phone');
    if (!store) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    if (status) store.status = status;

    if (extendDays) {
      const base = store.planExpiresAt && new Date(store.planExpiresAt) > new Date()
        ? new Date(store.planExpiresAt)
        : new Date();
      base.setDate(base.getDate() + Number(extendDays));
      store.planExpiresAt = base;
      if (store.status !== 'active') store.status = 'active';
    } else if (newPlanExpiry) {
      store.planExpiresAt = new Date(newPlanExpiry);
    }

    let referralRewarded = false;
    if (status === 'active') {
      if (!store.planExpiresAt || new Date(store.planExpiresAt) <= new Date()) {
        const planExpiresAt = new Date();
        planExpiresAt.setDate(planExpiresAt.getDate() + planDurationDays);
        store.planExpiresAt = planExpiresAt;
      }

      // Check and credit referral bonus if not yet credited
      const refResult = await creditReferralBonusIfNeeded(store, settings);
      referralRewarded = !!refResult?.rewarded;

      // Generate Tax/Membership Invoice for store activation
      const invoiceNumber = store.membershipInvoice?.invoiceNumber || `INV-SR-PLAN-${Date.now().toString().slice(-6)}-${Math.floor(1000 + Math.random() * 9000)}`;
      const paymentId = store.paymentDetails?.razorpayPaymentId || `RZP_VERIFIED_${Date.now().toString().slice(-6)}`;
      const effectivePlan = getEffectiveStorePlan(store);
      const feePaid = store.enrollmentFeePaid || effectivePlan?.price || 999;
      const planTitle = effectivePlan?.title || 'Merchant Store Enrollment Plan';

      if (effectivePlan && (!store.purchasedPlanSnapshot || !store.purchasedPlanSnapshot.title)) {
        store.purchasedPlanSnapshot = buildPlanSnapshot(
          effectivePlan,
          store.feePaidAt || new Date(),
          store.planExpiresAt
        );
      }

      store.membershipInvoice = {
        invoiceNumber,
        invoiceDate: new Date(),
        amount: feePaid,
        planTitle,
        paymentId,
      };

      const invoiceHtml = generateMembershipInvoiceHtml({
        invoiceNumber,
        invoiceDate: new Date(),
        vendorName: store.vendor?.name || 'Merchant',
        storeName: store.storeName,
        vendorEmail: store.email || store.vendor?.email,
        vendorPhone: store.phone,
        storeAddress: store.address,
        planTitle,
        planDurationDays,
        planExpiresAt: store.planExpiresAt,
        enrollmentFee: feePaid,
        paymentId,
      });

      // Dispatch store activated email with Invoice attached
      const vendorEmail = store.email || store.vendor?.email;
      if (vendorEmail) {
        try {
          await sendEmail({
            to: vendorEmail,
            subject: `🎉 Your Store "${store.storeName}" is Officially Live on SR Marketplace!`,
            text: `Congratulations! Your store ${store.storeName} is activated. Official Tax Invoice #${invoiceNumber} is attached.`,
            html: getStoreActivatedEmailTemplate({
              vendorName: store.vendor?.name || 'Merchant',
              storeName: store.storeName,
              planTitle,
              planDurationDays,
              planExpiresAt: store.planExpiresAt,
              enrollmentFee: feePaid,
              invoiceNumber,
              paymentId,
              dashboardLink: 'http://localhost:5173/vendor/dashboard',
              publicStoreLink: 'http://localhost:5173/stores',
            }),
            attachments: [
              {
                filename: `Invoice-${invoiceNumber}.html`,
                content: invoiceHtml,
                contentType: 'text/html',
              },
            ],
          });
        } catch (mErr) {
          console.warn('[Store Activated Email Note]', mErr.message);
        }
      }
    }

    await store.save();

    res.status(200).json({
      success: true,
      message: `Store status updated to ${status}`,
      store,
      referralRewarded,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get public business/contact settings for Footer, Contact, and About pages
// @route   GET /api/admin/public-settings (and /api/contact/site-settings)
// @access  Public
exports.getPublicSiteSettings = async (req, res, next) => {
  try {
    const pickPublic = (s = {}) => ({
      platformName: s.platformName || 'Sri Venkateswara India (SR Marketplace)',
      locationName: s.locationName || 'Whitefield, Bengaluru, Karnataka',
      address: s.address || 'RS Commercial Complex, Whitefield Main Road, Bengaluru, KA - 560066',
      city: s.city || 'Bengaluru',
      state: s.state || 'Karnataka',
      pincode: s.pincode || '560066',
      mapLink: s.mapLink || '',
      primaryPhone: s.primaryPhone || '+91 98765 43210',
      secondaryPhone: s.secondaryPhone || '',
      whatsappNumber: s.whatsappNumber || s.primaryPhone || '+91 98765 43210',
      supportEmail: s.supportEmail || 'support@srivenkateswaraindia.com',
      secondaryEmail: s.secondaryEmail || '',
      grievanceEmail: s.grievanceEmail || s.supportEmail || 'support@srivenkateswaraindia.com',
      businessHours: s.businessHours || 'Mon - Sat, 9:00 AM - 9:00 PM IST',
      aboutSummary:
        s.aboutSummary ||
        'Your premier multi-vendor marketplace connecting you directly with trusted local stores, verified brand outlets, and artisans across India.',
    });

    if (mongoose.connection.readyState !== 1) {
      return res.status(200).json({ success: true, settings: pickPublic(mockSettings) });
    }

    let settings = await PlatformSetting.findOne().lean();
    if (!settings) {
      settings = await PlatformSetting.create({});
    }
    res.status(200).json({ success: true, settings: pickPublic(settings) });
  } catch (err) {
    next(err);
  }
};

// @desc    Get platform settings
// @route   GET /api/admin/settings
// @access  Private (Admin)
exports.getPlatformSettings = async (req, res, next) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(200).json({ success: true, settings: mockSettings });
    }

    let settings = await PlatformSetting.findOne();
    if (!settings) {
      settings = await PlatformSetting.create({
        referralBonusAmount: 500,
        commissionRatePercent: 10,
        minWithdrawalAmount: 500,
      });
    }

    res.status(200).json({
      success: true,
      settings,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Update platform settings
// @route   PUT /api/admin/settings
// @access  Private (Admin)
exports.updatePlatformSettings = async (req, res, next) => {
  try {
    const {
      referralBonusAmount,
      commissionRatePercent,
      minWithdrawalAmount,
      platformName,
      locationName,
      address,
      city,
      state,
      pincode,
      mapLink,
      primaryPhone,
      secondaryPhone,
      whatsappNumber,
      supportEmail,
      secondaryEmail,
      grievanceEmail,
      businessHours,
      aboutSummary,
      customerReferralDiscountAmount,
      customerReferralMinSpend,
      customerReferralDiscountType,
      deodapAffiliateCommissionPercent,
      deodapProfitMarginPercent,
      enrollmentFee,
      planDurationDays,
    } = req.body;

    const stringFields = {
      platformName,
      locationName,
      address,
      city,
      state,
      pincode,
      mapLink,
      primaryPhone,
      secondaryPhone,
      whatsappNumber,
      supportEmail,
      secondaryEmail,
      grievanceEmail,
      businessHours,
      aboutSummary,
    };

    if (mongoose.connection.readyState !== 1) {
      if (referralBonusAmount !== undefined) mockSettings.referralBonusAmount = Number(referralBonusAmount);
      if (commissionRatePercent !== undefined) mockSettings.commissionRatePercent = Number(commissionRatePercent);
      if (minWithdrawalAmount !== undefined) mockSettings.minWithdrawalAmount = Number(minWithdrawalAmount);
      if (customerReferralDiscountAmount !== undefined) mockSettings.customerReferralDiscountAmount = Number(customerReferralDiscountAmount);
      if (customerReferralMinSpend !== undefined) mockSettings.customerReferralMinSpend = Number(customerReferralMinSpend);
      if (customerReferralDiscountType !== undefined) mockSettings.customerReferralDiscountType = customerReferralDiscountType;
      if (deodapAffiliateCommissionPercent !== undefined) mockSettings.deodapAffiliateCommissionPercent = Number(deodapAffiliateCommissionPercent);
      if (deodapProfitMarginPercent !== undefined) mockSettings.deodapProfitMarginPercent = Number(deodapProfitMarginPercent);
      if (enrollmentFee !== undefined) mockSettings.enrollmentFee = Number(enrollmentFee);
      if (planDurationDays !== undefined) mockSettings.planDurationDays = Number(planDurationDays);
      Object.entries(stringFields).forEach(([k, v]) => {
        if (v !== undefined) mockSettings[k] = String(v).trim();
      });

      return res.status(200).json({
        success: true,
        message: 'Platform settings updated successfully',
        settings: mockSettings,
      });
    }

    let settings = await PlatformSetting.findOne();
    if (!settings) {
      settings = new PlatformSetting();
    }

    if (referralBonusAmount !== undefined) settings.referralBonusAmount = Number(referralBonusAmount);
    if (commissionRatePercent !== undefined) settings.commissionRatePercent = Number(commissionRatePercent);
    if (minWithdrawalAmount !== undefined) settings.minWithdrawalAmount = Number(minWithdrawalAmount);
    if (customerReferralDiscountAmount !== undefined) settings.customerReferralDiscountAmount = Number(customerReferralDiscountAmount);
    if (customerReferralMinSpend !== undefined) settings.customerReferralMinSpend = Number(customerReferralMinSpend);
    if (customerReferralDiscountType !== undefined) settings.customerReferralDiscountType = customerReferralDiscountType;
    if (deodapAffiliateCommissionPercent !== undefined) settings.deodapAffiliateCommissionPercent = Number(deodapAffiliateCommissionPercent);
    if (deodapProfitMarginPercent !== undefined) settings.deodapProfitMarginPercent = Number(deodapProfitMarginPercent);
    if (enrollmentFee !== undefined) settings.enrollmentFee = Number(enrollmentFee);
    if (planDurationDays !== undefined) settings.planDurationDays = Number(planDurationDays);
    Object.entries(stringFields).forEach(([k, v]) => {
      if (v !== undefined) settings[k] = String(v).trim();
    });

    await settings.save();

    res.status(200).json({
      success: true,
      message: 'Platform settings updated successfully',
      settings,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Admin directly settles vendor wallet balance (transfers payout and reduces wallet)
// @route   POST /api/admin/settle-vendor-wallet
// @access  Private (Admin)
exports.settleVendorWallet = async (req, res, next) => {
  try {
    const { vendorId, amount, transactionReference, notes } = req.body;

    if (!vendorId) {
      return res.status(400).json({ success: false, message: 'Vendor ID is required' });
    }

    const settleAmount = Number(amount);
    if (!settleAmount || settleAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Valid settlement amount is required' });
    }

    if (mongoose.connection.readyState !== 1) {
      const vendor = mockUsers.find((u) => u._id === vendorId || u.id === vendorId);
      if (!vendor) {
        return res.status(404).json({ success: false, message: 'Vendor user not found' });
      }

      if ((vendor.walletBalance || 0) < settleAmount) {
        return res.status(400).json({
          success: false,
          message: `Cannot settle ₹${settleAmount}. Vendor available balance is ₹${vendor.walletBalance || 0}`,
        });
      }

      vendor.walletBalance -= settleAmount;
      const store = mockStores.find((s) => s.vendor === vendor._id || s.vendor?._id === vendor._id);
      const settlement = {
        _id: `settle_${Date.now()}`,
        vendor: vendor._id,
        store: store?._id,
        amount: settleAmount,
        status: 'completed',
        transactionReference: transactionReference || `TXN-ADM-${Date.now()}`,
        adminNotes: notes || 'Direct bank settlement processed by Administrator',
        bankDetails: store?.bankDetails || {},
        settledAt: new Date(),
        createdAt: new Date(),
      };
      mockSettlements.unshift(settlement);
      mockTransactions.unshift({
        _id: `tx_${Date.now()}`,
        vendor: vendor._id,
        type: 'settlement_payout',
        amount: -settleAmount,
        description: `Direct Bank Settlement Disbursement: ₹${settleAmount} (Ref: ${settlement.transactionReference})`,
        referenceId: settlement._id,
        status: 'completed',
        balanceAfter: vendor.walletBalance,
        createdAt: new Date(),
      });

      try {
        await createNotification({
          recipient: vendor._id,
          role: 'vendor',
          type: 'settlement_payout',
          title: '💸 Direct Bank Settlement Processed',
          message: `₹${settleAmount.toLocaleString('en-IN')} has been settled to your bank account. Ref: ${settlement.transactionReference}`,
          link: '/vendor/wallet',
          metadata: { settlementId: settlement._id, amount: settleAmount },
        });
      } catch (_) {}

      return res.status(200).json({
        success: true,
        message: `Successfully settled ₹${settleAmount} for ${vendor.name}! Wallet balance reduced to ₹${vendor.walletBalance}.`,
        remainingBalance: vendor.walletBalance,
        settlement,
      });
    }

    const vendor = await User.findById(vendorId);
    if (!vendor) {
      return res.status(404).json({ success: false, message: 'Vendor user not found' });
    }

    if ((vendor.walletBalance || 0) < settleAmount) {
      return res.status(400).json({
        success: false,
        message: `Cannot settle ₹${settleAmount}. Vendor available balance is ₹${vendor.walletBalance || 0}`,
      });
    }

    // Deduct settled amount from vendor's wallet balance
    vendor.walletBalance -= settleAmount;
    await vendor.save();

    const store = await Store.findOne({ vendor: vendor._id });

    // Record completed settlement record
    const settlement = await Settlement.create({
      vendor: vendor._id,
      store: store?._id,
      amount: settleAmount,
      status: 'completed',
      transactionReference: transactionReference || `TXN-ADM-${Date.now()}`,
      adminNotes: notes || 'Direct bank settlement processed by Administrator',
      bankDetails: store?.bankDetails || {},
      settledAt: new Date(),
    });

    // Record ledger transaction
    await WalletTransaction.create({
      vendor: vendor._id,
      type: 'settlement_payout',
      amount: -settleAmount,
      description: `Direct Bank Settlement Disbursement: ₹${settleAmount} (Ref: ${settlement.transactionReference})`,
      referenceId: settlement._id.toString(),
      status: 'completed',
      balanceAfter: vendor.walletBalance,
    });

    try {
      await createNotification({
        recipient: vendor._id,
        role: 'vendor',
        type: 'settlement_payout',
        title: '💸 Direct Bank Settlement Processed',
        message: `₹${settleAmount.toLocaleString('en-IN')} has been settled to your bank account. Ref: ${settlement.transactionReference}`,
        link: '/vendor/wallet',
        metadata: { settlementId: settlement._id, amount: settleAmount },
      });
    } catch (_) {}

    res.status(200).json({
      success: true,
      message: `Successfully settled ₹${settleAmount} for ${vendor.name}! Wallet balance reduced to ₹${vendor.walletBalance}.`,
      remainingBalance: vendor.walletBalance,
      settlement,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get detailed Admin Dropship Commission audit ledger
// @route   GET /api/admin/commissions
// @access  Private (Admin)
exports.getAdminCommissionLedger = async (req, res, next) => {
  try {
    let admin = null;
    let transactions = [];
    let totalDropshipCommission = 0;

    if (mongoose.connection.readyState === 1) {
      admin = await User.findOne({ role: 'admin' });
      transactions = await WalletTransaction.find({ type: 'dropship_commission' })
        .sort({ createdAt: -1 })
        .limit(100);

      const orders = await Order.find({ 'items.isDropshipped': true });
      totalDropshipCommission = orders.reduce((sum, o) => {
        return sum + (o.items || []).reduce((iSum, item) => {
          return iSum + (item.isDropshipped ? (item.commissionEarned || item.profitMargin || 0) : 0);
        }, 0);
      }, 0);
    } else {
      admin = mockUsers.find((u) => u.role === 'admin') || mockUsers[0];
      transactions = mockTransactions.filter((t) => t.type === 'dropship_commission');
    }

    res.status(200).json({
      success: true,
      adminWalletBalance: admin?.walletBalance || 0,
      totalDropshipCommission,
      transactionCount: transactions.length,
      transactions,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get full Admin Transaction Analysis & 5-Level Referral Analysis + Vendor Wallet Balances
// @route   GET /api/admin/wallet-referral-analytics
// @access  Private (Admin)
exports.getWalletAndReferralAnalytics = async (req, res, next) => {
  try {
    const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

    let transactions = [];
    let vendorUsers = [];
    let stores = [];
    let settlements = [];

    if (mongoose.connection.readyState === 1) {
      [transactions, vendorUsers, stores, settlements] = await Promise.all([
        WalletTransaction.find()
          .populate('vendor', 'name email phone referralCode walletBalance')
          .populate('referredVendor', 'name email referralCode')
          .sort({ createdAt: -1 })
          .lean(),
        User.find({ $or: [{ role: 'vendor' }, { walletBalance: { $gt: 0 } }] })
          .select('name email phone referralCode referredBy walletBalance store createdAt')
          .lean(),
        Store.find()
          .select('vendor storeName phone status bankDetails activePlan purchasedPlanSnapshot enrollmentFeePaid planExpiresAt referralCodeUsed')
          .populate('activePlan', 'title price durationDays')
          .lean(),
        Settlement.find().select('vendor amount status').lean(),
      ]);
    } else {
      transactions = mockTransactions || [];
      vendorUsers = (mockUsers || []).filter((u) => u.role === 'vendor' || (u.walletBalance || 0) > 0);
      stores = mockStores || [];
      settlements = mockSettlements || [];
    }

    const storeByVendorId = new Map();
    for (const s of stores) {
      const vid = String(s.vendor?._id || s.vendor || '');
      if (vid) storeByVendorId.set(vid, s);
    }

    // Build direct referral count per user
    const directCountByUserId = new Map();
    for (const u of vendorUsers) {
      if (u.referredBy) {
        const pid = String(u.referredBy);
        directCountByUserId.set(pid, (directCountByUserId.get(pid) || 0) + 1);
      }
    }

    // Aggregate transaction & 5-level referral analytics
    const levelStats = new Map(
      REFERRAL_LEVEL_RATES.map((r) => [
        r.level,
        {
          level: r.level,
          percentage: r.percentage,
          txCount: 0,
          totalAmount: 0,
          purchaseCount: 0,
          purchaseAmount: 0,
          renewalCount: 0,
          renewalAmount: 0,
        },
      ])
    );

    const referralEarnedByVendorId = new Map();
    const settledByVendorId = new Map();
    const orderEarnedByVendorId = new Map();
    const purchaseCountByReferrerId = new Map();
    const renewalCountByReferrerId = new Map();

    let totalReferralCommissionPaid = 0;
    let initialPurchaseReferralTotal = 0;
    let renewalReferralTotal = 0;
    let totalOrderEarningsCredited = 0;
    let totalDropshipCommission = 0;
    let totalCredits = 0;
    let totalDebits = 0;

    for (const tx of transactions) {
      const amt = Number(tx.amount || 0);
      const vid = String(tx.vendor?._id || tx.vendor || '');
      if (amt >= 0) totalCredits = round2(totalCredits + amt);
      else totalDebits = round2(totalDebits + Math.abs(amt));

      if (tx.type === 'referral_bonus' && tx.status === 'completed') {
        totalReferralCommissionPaid = round2(totalReferralCommissionPaid + amt);
        referralEarnedByVendorId.set(vid, round2((referralEarnedByVendorId.get(vid) || 0) + amt));

        const isRenewal = tx.eventType === 'renewal' || /renewal/i.test(tx.description || '');
        if (isRenewal) {
          renewalReferralTotal = round2(renewalReferralTotal + amt);
          renewalCountByReferrerId.set(vid, (renewalCountByReferrerId.get(vid) || 0) + 1);
        } else {
          initialPurchaseReferralTotal = round2(initialPurchaseReferralTotal + amt);
          purchaseCountByReferrerId.set(vid, (purchaseCountByReferrerId.get(vid) || 0) + 1);
        }

        const lvl = levelStats.has(tx.referralLevel) ? tx.referralLevel : 1;
        const stat = levelStats.get(lvl);
        stat.txCount += 1;
        stat.totalAmount = round2(stat.totalAmount + amt);
        if (isRenewal) {
          stat.renewalCount += 1;
          stat.renewalAmount = round2(stat.renewalAmount + amt);
        } else {
          stat.purchaseCount += 1;
          stat.purchaseAmount = round2(stat.purchaseAmount + amt);
        }
      } else if (tx.type === 'order_earning' && amt > 0) {
        totalOrderEarningsCredited = round2(totalOrderEarningsCredited + amt);
        orderEarnedByVendorId.set(vid, round2((orderEarnedByVendorId.get(vid) || 0) + amt));
      } else if (tx.type === 'dropship_commission' && amt > 0) {
        totalDropshipCommission = round2(totalDropshipCommission + amt);
      }
    }

    let totalSettledPayouts = 0;
    let pendingSettlementAmount = 0;
    let pendingSettlementCount = 0;
    for (const stl of settlements) {
      const amt = Number(stl.amount || 0);
      const vid = String(stl.vendor?._id || stl.vendor || '');
      if (stl.status === 'completed') {
        totalSettledPayouts = round2(totalSettledPayouts + amt);
        settledByVendorId.set(vid, round2((settledByVendorId.get(vid) || 0) + amt));
      } else if (stl.status === 'pending' || stl.status === 'requested') {
        pendingSettlementAmount = round2(pendingSettlementAmount + amt);
        pendingSettlementCount += 1;
      }
    }

    const totalWalletLiability = round2(
      vendorUsers.reduce((sum, u) => sum + Number(u.walletBalance || 0), 0)
    );

    const vendorWallets = vendorUsers
      .map((u) => {
        const uid = String(u._id);
        const st = storeByVendorId.get(uid);
        const effectivePlan = st?.purchasedPlanSnapshot?.title ? st.purchasedPlanSnapshot : st?.activePlan;
        const referralEarned = referralEarnedByVendorId.get(uid) || 0;
        const orderEarned = orderEarnedByVendorId.get(uid) || 0;
        const settledTotal = settledByVendorId.get(uid) || 0;
        const balance = round2(u.walletBalance || 0);
        return {
          vendorId: u._id,
          name: u.name,
          email: u.email,
          phone: u.phone || st?.phone || '',
          referralCode: u.referralCode || '',
          storeId: st?._id || null,
          storeName: st?.storeName || `${u.name}'s Store`,
          storeStatus: st?.status || 'none',
          planTitle: effectivePlan?.title || '',
          bankDetails: st?.bankDetails || {},
          walletBalance: balance,
          referralEarned,
          orderEarned,
          settledTotal,
          directReferralsCount: directCountByUserId.get(uid) || 0,
          purchaseCommissionCount: purchaseCountByReferrerId.get(uid) || 0,
          renewalCommissionCount: renewalCountByReferrerId.get(uid) || 0,
        };
      })
      .filter((v) => v.walletBalance > 0 || v.referralEarned > 0 || v.settledTotal > 0 || v.directReferralsCount > 0)
      .sort((a, b) => b.walletBalance - a.walletBalance || b.referralEarned - a.referralEarned);

    const topReferrers = [...vendorWallets]
      .filter((v) => v.referralEarned > 0 || v.directReferralsCount > 0)
      .sort((a, b) => b.referralEarned - a.referralEarned || b.directReferralsCount - a.directReferralsCount);

    const referralTransactions = transactions.filter((t) => t.type === 'referral_bonus');

    res.status(200).json({
      success: true,
      summary: {
        totalWalletLiability,
        totalReferralCommissionPaid,
        initialPurchaseReferralTotal,
        renewalReferralTotal,
        totalOrderEarningsCredited,
        totalDropshipCommission,
        totalSettledPayouts,
        pendingSettlementAmount,
        pendingSettlementCount,
        totalCredits,
        totalDebits,
        totalTransactionsCount: transactions.length,
        referralTransactionsCount: referralTransactions.length,
      },
      vendorWallets,
      referralAnalytics: {
        commissionRates: REFERRAL_LEVEL_RATES,
        levelBreakdown: Array.from(levelStats.values()),
        topReferrers,
        referralTransactions,
      },
      transactions,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Admin grants or revokes vendor permission to list admin products
// @route   PUT /api/admin/vendors/:storeId/catalog-access
// @access  Private (Admin)
exports.updateVendorCatalogAccess = async (req, res, next) => {
  try {
    const { storeId } = req.params;
    const { status, adminNotes } = req.body; // 'approved' or 'rejected'

    let store = null;
    if (mongoose.connection.readyState === 1) {
      store = await Store.findById(storeId).populate('vendor');
    } else {
      store = mockStores.find((s) => s._id === storeId);
    }

    if (!store) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    if (!store.adminCatalogAccess) {
      store.adminCatalogAccess = {};
    }

    store.adminCatalogAccess.status = status || 'approved';
    store.adminCatalogAccess.adminNotes = adminNotes || '';
    if (status === 'approved') {
      store.adminCatalogAccess.approvedAt = new Date();
    }
    if (mongoose.connection.readyState === 1) {
      await store.save();
    }

    // Notify vendor
    try {
      await createNotification({
        recipient: store.vendor?._id || store.vendor,
        role: 'vendor',
        type: 'catalog_access',
        title: status === 'approved' ? '✅ Admin Catalog Access Approved!' : '❌ Catalog Access Request Update',
        message: status === 'approved'
          ? `You can now select products from the official Admin Catalog to sell in "${store.storeName}" with central delivery.`
          : `Your request for Admin Catalog access was reviewed: ${adminNotes || 'Contact support for more details.'}`,
        link: '/vendor/products',
      });
    } catch (_) {}

    res.status(200).json({
      success: true,
      message: `Admin catalog access status updated to ${status}`,
      store,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Permanently delete a vendor, their store, and all catalog products
// @route   DELETE /api/admin/vendors/:storeId
// @access  Private (Admin)
exports.deleteVendorStore = async (req, res, next) => {
  try {
    const { storeId } = req.params;

    let store = null;
    let vendorId = null;

    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(storeId)) {
        store = await Store.findById(storeId);
      }
      if (!store) {
        store = await Store.findOne({
          $or: [
            { slug: storeId },
            { slug: storeId.toLowerCase() },
            { storeName: new RegExp(`^${storeId}$`, 'i') },
          ],
        });
      }

      if (!store) {
        return res.status(404).json({ success: false, message: 'Merchant store not found' });
      }

      vendorId = store.vendor?._id || store.vendor;
      const storeName = store.storeName;

      // 1. Delete all products belonging to this vendor or store (vendor-uploaded and VND... sourced clones)
      const deleteProductQuery = {
        $or: [
          { store: store._id },
          ...(vendorId ? [{ vendor: vendorId }] : []),
        ],
      };
      const deletedProducts = await Product.deleteMany(deleteProductQuery);

      // 2. Delete the store document
      await Store.findByIdAndDelete(store._id);

      // 3. Delete the vendor User account
      if (vendorId) {
        await User.findByIdAndDelete(vendorId);
      }

      // 4. Clean up notifications linked to vendor or store
      if (vendorId) {
        await Notification.deleteMany({
          $or: [
            { recipient: vendorId },
            { 'metadata.storeId': store._id.toString() },
          ],
        });
      }

      return res.status(200).json({
        success: true,
        message: `Store "${storeName}", vendor account, and ${deletedProducts.deletedCount || 0} product listing(s) permanently deleted.`,
        deletedStoreId: store._id,
      });
    } else {
      // Mock store mode fallback
      const storeIdx = mockStores.findIndex((s) => s._id === storeId || s.slug === storeId);
      if (storeIdx === -1) {
        return res.status(404).json({ success: false, message: 'Merchant store not found' });
      }

      store = mockStores[storeIdx];
      vendorId = store.vendor?._id || store.vendor;
      const storeName = store.storeName;

      // 1. Remove all products belonging to this store/vendor
      let deletedCount = 0;
      for (let i = mockProducts.length - 1; i >= 0; i--) {
        const p = mockProducts[i];
        if (p.store === store._id || p.vendor === vendorId || p.storeId === store._id) {
          mockProducts.splice(i, 1);
          deletedCount++;
        }
      }

      // 2. Remove store
      mockStores.splice(storeIdx, 1);

      // 3. Remove vendor user
      if (vendorId) {
        const uIdx = mockUsers.findIndex((u) => u._id === vendorId);
        if (uIdx !== -1) {
          mockUsers.splice(uIdx, 1);
        }
      }

      // 4. Remove mock notifications
      if (vendorId) {
        for (let i = mockNotifications.length - 1; i >= 0; i--) {
          if (mockNotifications[i].recipient === vendorId) {
            mockNotifications.splice(i, 1);
          }
        }
      }

      return res.status(200).json({
        success: true,
        message: `Store "${storeName}", vendor account, and ${deletedCount} product listing(s) permanently deleted.`,
        deletedStoreId: store._id,
      });
    }
  } catch (err) {
    next(err);
  }
};

// @desc    Get live notification/pending badge counts for each Admin sidebar section
// @route   GET /api/admin/sidebar-counts
// @access  Private (Admin)
exports.getSidebarCounts = async (req, res, next) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      const vendors = (mockStores || []).filter(
        (s) =>
          s.status === 'pending_admin_approval' ||
          s.status === 'pending' ||
          s.adminCatalogAccess?.status === 'requested'
      ).length;
      const dropshipOrders = (mockOrders || []).filter((o) =>
        (o.items || []).some(
          (i) =>
            (i.isDropshipped || i.sourceType === 'admin_catalog' || i.fulfillmentType === 'admin_central') &&
            (i.deliveryStatus || 'Processing') === 'Processing'
        )
      ).length;
      const vendorOrders = (mockOrders || []).filter((o) =>
        (o.items || []).some(
          (i) =>
            !i.isDropshipped &&
            i.sourceType !== 'admin_catalog' &&
            i.fulfillmentType !== 'admin_central' &&
            !i.sourceAdminProduct &&
            i.vendor &&
            ((i.deliveryStatus || 'Processing') === 'Processing' || !i.vendorSettled)
        )
      ).length;
      const payouts = (mockSettlements || []).filter((s) => s.status === 'requested').length;
      const notifications = (mockNotifications || []).filter((n) => n.role === 'admin' && !n.isRead).length;
      return res.status(200).json({
        success: true,
        counts: { vendors, dropshipOrders, vendorOrders, payouts, notifications },
      });
    }

    const [vendorPendingCount, payoutsCount, unreadNotifsCount, activeOrders] = await Promise.all([
      Store.countDocuments({
        $or: [
          { status: { $in: ['pending_admin_approval', 'pending'] } },
          { 'adminCatalogAccess.status': 'requested' },
        ],
      }),
      Settlement.countDocuments({ status: 'requested' }),
      Notification.countDocuments({ role: 'admin', isRead: false }),
      Order.find({
        $or: [{ paymentStatus: 'paid' }, { paymentStatus: 'Completed' }, { paymentMethod: 'Wallet' }],
      })
        .select('items.isDropshipped items.sourceType items.fulfillmentType items.sourceAdminProduct items.vendor items.deliveryStatus items.vendorSettled')
        .lean(),
    ]);

    let dropshipOrders = 0;
    let vendorOrders = 0;
    activeOrders.forEach((o) => {
      const items = o.items || [];
      const hasPendingDropship = items.some(
        (i) =>
          (i.isDropshipped || i.sourceType === 'admin_catalog' || i.fulfillmentType === 'admin_central' || !!i.sourceAdminProduct) &&
          (i.deliveryStatus || 'Processing') === 'Processing'
      );
      if (hasPendingDropship) dropshipOrders += 1;

      const hasPendingVendorOrder = items.some(
        (i) =>
          !i.isDropshipped &&
          i.sourceType !== 'admin_catalog' &&
          i.fulfillmentType !== 'admin_central' &&
          !i.sourceAdminProduct &&
          i.vendor &&
          ((i.deliveryStatus || 'Processing') === 'Processing' || (i.deliveryStatus === 'Delivered' && !i.vendorSettled))
      );
      if (hasPendingVendorOrder) vendorOrders += 1;
    });

    res.status(200).json({
      success: true,
      counts: {
        vendors: vendorPendingCount,
        dropshipOrders,
        vendorOrders,
        payouts: payoutsCount,
        notifications: unreadNotifsCount,
      },
    });
  } catch (err) {
    next(err);
  }
};
