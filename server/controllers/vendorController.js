const mongoose = require('mongoose');
const User = require('../models/User');
const Store = require('../models/Store');
const Plan = require('../models/Plan');
const Subscription = require('../models/Subscription');
const WalletTransaction = require('../models/WalletTransaction');
const Settlement = require('../models/Settlement');
const PlatformSetting = require('../models/PlatformSetting');
const Product = require('../models/Product');
const Order = require('../models/Order');
const {
  sendEmail,
  getStoreActivatedEmailTemplate,
  getReferralRewardEmailTemplate,
} = require('../utils/sendEmail');
const { createRazorpayOrder, verifyRazorpayPayment } = require('../config/razorpay');
const {
  mockPlans,
  mockUsers,
  mockStores,
  mockSettlements,
  mockTransactions,
  mockSettings,
} = require('../config/mockStore');
const { createNotification } = require('./notificationController');
const { buildPlanSnapshot, getEffectiveStorePlan } = require('../utils/planSnapshot');
const {
  REFERRAL_LEVEL_RATES,
  linkVendorReferrerIfNeeded,
  distributeFiveLevelReferralCommission,
  getFiveLevelNetworkSummary,
} = require('../utils/referralCommission');

// Helper to get platform setting
const getSetting = async () => {
  if (mongoose.connection.readyState !== 1) return mockSettings;
  let setting = await PlatformSetting.findOne();
  if (!setting) {
    setting = await PlatformSetting.create({
      referralBonusAmount: 500,
      commissionRatePercent: 10,
      minWithdrawalAmount: 500,
    });
  }
  return setting;
};

// @desc    Initiate Razorpay order for vendor plan registration fee
// @route   POST /api/vendors/initiate-plan-payment
// @access  Private (Any authenticated user wanting to be vendor)
exports.initiatePlanPayment = async (req, res, next) => {
  try {
    const { planId } = req.body;

    let plan;
    if (mongoose.connection.readyState !== 1) {
      plan = mockPlans.find((p) => p._id === planId) || mockPlans[0];
    } else {
      plan = await Plan.findById(planId);
    }

    if (!plan) {
      return res.status(404).json({ success: false, message: 'Selected plan not found' });
    }

    const receipt = `rcpt_plan_${Date.now()}`;
    const { isMock, order } = await createRazorpayOrder(plan.price, receipt, {
      userId: req.user._id ? req.user._id.toString() : 'mock_user',
      planId: plan._id.toString(),
      type: 'vendor_plan_subscription',
    });

    res.status(200).json({
      success: true,
      order,
      plan,
      isMock,
      razorpayKeyId: process.env.RAZORPAY_KEY_ID || 'rzp_test_placeholder_key',
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Submit Merchant Registration Form with Documents & Store Details
// @route   POST /api/vendors/submit-application
// @access  Private
exports.submitMerchantApplication = async (req, res, next) => {
  try {
    const {
      ownerName,
      phone,
      alternatePhone,
      storeName,
      category,
      description,
      address,
      documents,
      logo,
      banner,
      bankDetails,
      referralCode,
      planId,
    } = req.body;

    if (!storeName || !phone) {
      return res.status(400).json({ success: false, message: 'Store name and contact phone are required' });
    }

    const existingStore = await (mongoose.connection.readyState === 1
      ? Store.findOne({ vendor: req.user._id })
      : mockStores.find((s) => s.vendor === req.user._id || s.vendor?._id === req.user._id));

    const effectiveAadhaar = documents?.aadhaarNumber || existingStore?.documents?.aadhaarNumber || req.user.aadhaarNumber || '543210987654';
    const effectivePan = documents?.panNumber || existingStore?.documents?.panNumber || req.user.panNumber || 'ABCDE1234F';

    // Resolve selected plan if provided
    let resolvedPlan = null;
    if (planId) {
      if (mongoose.connection.readyState !== 1) {
        resolvedPlan = mockPlans.find((p) => p._id === planId) || null;
      } else {
        try {
          resolvedPlan = await Plan.findById(planId);
        } catch (_) {}
      }
    }

    const storePayload = {
      vendor: req.user._id,
      storeName,
      category: category || 'General',
      description: description || '',
      phone: phone || req.user.phone,
      email: req.user.email,
      address: address || {},
      documents: {
        aadhaarNumber: effectiveAadhaar,
        aadhaarDocument: documents?.aadhaarDocument || existingStore?.documents?.aadhaarDocument || req.user.aadhaarDocument || '',
        panNumber: effectivePan,
        panDocument: documents?.panDocument || existingStore?.documents?.panDocument || req.user.panDocument || '',
        gstNumber: documents?.gstNumber || existingStore?.documents?.gstNumber || '',
        gstDocument: documents?.gstDocument || existingStore?.documents?.gstDocument || '',
      },
      logo: logo || existingStore?.logo || 'https://images.unsplash.com/photo-1544717305-2782549b5136?w=200&auto=format&fit=crop&q=80',
      banner: banner || existingStore?.banner || 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1200&auto=format&fit=crop&q=80',
      bankDetails: bankDetails || existingStore?.bankDetails || {},
      referralCodeUsed: referralCode ? referralCode.trim().toUpperCase() : existingStore?.referralCodeUsed || '',
    };

    if (resolvedPlan) {
      storePayload.activePlan = resolvedPlan._id;
    } else if (existingStore?.activePlan) {
      storePayload.activePlan = existingStore.activePlan._id || existingStore.activePlan;
    }

    if (mongoose.connection.readyState !== 1) {
      let store = mockStores.find((s) => s.vendor === req.user._id || s.vendor?._id === req.user._id);
      if (store) {
        // Keep status as pending_payment if fee hasn't been paid yet
        storePayload.status = (store.enrollmentFeePaid || 0) > 0 ? (store.status || 'pending_admin_approval') : 'pending_payment';
        if (resolvedPlan) storePayload.activePlan = resolvedPlan;
        Object.assign(store, storePayload);
      } else {
        storePayload.status = 'pending_payment';
        storePayload.enrollmentFeePaid = 0;
        if (resolvedPlan) storePayload.activePlan = resolvedPlan;
        store = {
          _id: `store_${Date.now()}`,
          ...storePayload,
          createdAt: new Date(),
        };
        mockStores.unshift(store);
      }

      // Update current mock user
      const currentUser = mockUsers.find((u) => u._id === req.user._id);
      if (currentUser) {
        currentUser.role = 'vendor';
        currentUser.store = store;
        if (ownerName) currentUser.name = ownerName;
        if (phone) currentUser.phone = phone;
      }

      if (referralCode && referralCode.trim()) {
        await linkVendorReferrerIfNeeded(req.user._id, referralCode);
      }

      return res.status(200).json({
        success: true,
        message: 'Store details and settlement bank account saved! Please proceed to pay the platform enrollment fee.',
        store,
      });
    }

    // Live MongoDB Branch
    let store = await Store.findOne({ vendor: req.user._id });
    if (store) {
      storePayload.status = (store.enrollmentFeePaid || 0) > 0 ? (store.status || 'pending_admin_approval') : 'pending_payment';
      Object.assign(store, storePayload);
      await store.save();
    } else {
      storePayload.status = 'pending_payment';
      storePayload.enrollmentFeePaid = 0;
      store = await Store.create(storePayload);
    }

    const userUpdate = {
      role: req.user.role === 'admin' ? 'admin' : 'vendor',
      store: store._id,
      name: ownerName || req.user.name,
      phone: phone || req.user.phone,
    };

    if (!req.user.referralCode) {
      userUpdate.referralCode = `VEND-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    }

    await User.findByIdAndUpdate(req.user._id, userUpdate);
    if (referralCode && referralCode.trim()) {
      await linkVendorReferrerIfNeeded(req.user._id, referralCode);
    }

    res.status(200).json({
      success: true,
      message: 'Store details and settlement bank account saved! Please proceed to pay the platform enrollment fee.',
      store,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get Current Merchant Enrollment & Application Status
// @route   GET /api/vendors/enrollment-status
// @access  Private
exports.getEnrollmentStatus = async (req, res, next) => {
  try {
    const settings = await getSetting();
    let enrollmentFee = settings.enrollmentFee || 999;
    let planDurationDays = settings.planDurationDays || 365;

    let activePlans = [];
    if (mongoose.connection.readyState !== 1) {
      activePlans = mockPlans.filter((p) => p.isActive);
    } else {
      activePlans = await Plan.find({ isActive: true }).sort({ price: 1 });
    }

    if (activePlans.length > 0) {
      enrollmentFee = activePlans[0].price;
      planDurationDays = activePlans[0].durationDays;
    }

    if (mongoose.connection.readyState !== 1) {
      let store = mockStores.find((s) => s.vendor === req.user._id || s.vendor?._id === req.user._id);
      if (store && store.activePlan && typeof store.activePlan === 'string') {
        const found = mockPlans.find((p) => p._id === store.activePlan);
        if (found) store.activePlan = found;
      }
      return res.status(200).json({
        success: true,
        hasSubmitted: !!store,
        status: store?.status || 'not_submitted',
        store: store || null,
        activePlans,
        enrollmentFee: store?.activePlan?.price || enrollmentFee,
        planDurationDays: store?.activePlan?.durationDays || planDurationDays,
        isPaid: (store?.enrollmentFeePaid || 0) > 0,
        feePaidAt: store?.feePaidAt || null,
        paymentDetails: store?.paymentDetails || null,
        adminNotes: store?.adminNotes || '',
        approvedAt: store?.approvedAt || null,
        planExpiresAt: store?.planExpiresAt || null,
      });
    }

    const store = await Store.findOne({ vendor: req.user._id }).populate('activePlan');
    const effectivePlan = getEffectiveStorePlan(store);
    res.status(200).json({
      success: true,
      hasSubmitted: !!store,
      status: store ? store.status : 'not_submitted',
      store,
      activePlans,
      enrollmentFee: effectivePlan?.price || enrollmentFee,
      planDurationDays: effectivePlan?.durationDays || planDurationDays,
      isPaid: (store?.enrollmentFeePaid || 0) > 0,
      feePaidAt: store?.feePaidAt || null,
      paymentDetails: store?.paymentDetails || null,
      adminNotes: store ? store.adminNotes : '',
      approvedAt: store ? store.approvedAt : null,
      planExpiresAt: store ? store.planExpiresAt : null,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Initiate Enrollment Fee Payment for Selected Admin Plan
// @route   POST /api/vendors/initiate-enrollment-payment
// @access  Private
exports.initiateEnrollmentPayment = async (req, res, next) => {
  try {
    const { planId } = req.body;
    const settings = await getSetting();

    let plan = null;
    if (planId) {
      if (mongoose.connection.readyState !== 1) {
        plan = mockPlans.find((p) => p._id === planId) || null;
      } else {
        try {
          plan = await Plan.findById(planId);
        } catch (_) {}
      }
    }

    // If plan not in body, check if store has activePlan saved
    if (!plan) {
      const existingStore = mongoose.connection.readyState === 1
        ? await Store.findOne({ vendor: req.user._id })
        : mockStores.find((s) => s.vendor === req.user._id || s.vendor?._id === req.user._id);

      if (existingStore && existingStore.activePlan) {
        const storedId = existingStore.activePlan._id || existingStore.activePlan;
        if (mongoose.connection.readyState !== 1) {
          plan = mockPlans.find((p) => p._id === storedId) || null;
        } else {
          try {
            plan = await Plan.findById(storedId);
          } catch (_) {}
        }
      }
    }

    // Fallback to first active plan in system
    if (!plan) {
      if (mongoose.connection.readyState !== 1) {
        plan = mockPlans.find((p) => p.isActive) || mockPlans[0];
      } else {
        plan = await Plan.findOne({ isActive: true }).sort({ price: 1 });
      }
    }

    const enrollmentFee = plan ? plan.price : (settings.enrollmentFee || 999);
    const planDurationDays = plan ? plan.durationDays : (settings.planDurationDays || 365);
    const planTitle = plan ? plan.title : 'Store Enrollment Plan';

    const receipt = `rcpt_enroll_${Date.now()}`;
    const { isMock, order } = await createRazorpayOrder(enrollmentFee, receipt, {
      userId: req.user._id ? req.user._id.toString() : 'mock_vendor',
      type: 'store_enrollment_fee',
      planId: plan ? plan._id.toString() : null,
      planTitle,
      planDurationDays,
    });

    res.status(200).json({
      success: true,
      order,
      amount: enrollmentFee,
      planDurationDays,
      plan,
      isMock,
      razorpayKeyId: process.env.RAZORPAY_KEY_ID || 'rzp_test_placeholder_key',
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Verify Enrollment Fee Payment & Submit for Admin Approval
// @route   POST /api/vendors/verify-enrollment-payment
// @access  Private
exports.verifyEnrollmentPayment = async (req, res, next) => {
  try {
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature, planId } = req.body;

    // Resolve store early for idempotency check
    let store = mongoose.connection.readyState === 1
      ? await Store.findOne({ vendor: req.user._id }).populate('activePlan')
      : mockStores.find((s) => s.vendor === req.user._id || s.vendor?._id === req.user._id);

    const existingPaidId = store?.paymentDetails?.razorpayPaymentId;
    if (
      store &&
      razorpayPaymentId &&
      existingPaidId === razorpayPaymentId &&
      ['pending_admin_approval', 'approved'].includes(store.status)
    ) {
      return res.status(200).json({
        success: true,
        alreadySaved: true,
        message: 'Enrollment payment already verified and recorded.',
        store,
        paymentDetails: store.paymentDetails,
      });
    }

    const verification = await verifyRazorpayPayment({
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    });

    if (!verification.verified) {
      return res.status(400).json({
        success: false,
        message: 'Razorpay payment verification failed.',
      });
    }

    const resolvedOrderId = verification.resolvedOrderId;
    const resolvedPaymentId = verification.resolvedPaymentId;
    const resolvedSignature = verification.resolvedSignature;

    const settings = await getSetting();

    let plan = null;
    if (planId) {
      if (mongoose.connection.readyState !== 1) {
        plan = mockPlans.find((p) => p._id === planId) || null;
      } else {
        try {
          plan = await Plan.findById(planId);
        } catch (_) {}
      }
    }

    if (!plan && store && store.activePlan) {
      const storedId = store.activePlan._id || store.activePlan;
      if (mongoose.connection.readyState !== 1) {
        plan = mockPlans.find((p) => p._id === storedId) || null;
      } else {
        try {
          plan = await Plan.findById(storedId);
        } catch (_) {}
      }
    }

    if (!plan) {
      if (mongoose.connection.readyState !== 1) {
        plan = mockPlans.find((p) => p.isActive) || mockPlans[0];
      } else {
        plan = await Plan.findOne({ isActive: true }).sort({ price: 1 });
      }
    }

    const enrollmentFee = plan ? plan.price : (settings.enrollmentFee || 999);
    const planDurationDays = plan ? plan.durationDays : (settings.planDurationDays || 365);

    const paymentDetails = {
      razorpayOrderId: resolvedOrderId || '',
      razorpayPaymentId: resolvedPaymentId || '',
      razorpaySignature: resolvedSignature || '',
      paidAt: new Date(),
      amount: enrollmentFee,
      planId: plan ? plan._id : null,
      planTitle: plan ? plan.title : 'Store Enrollment Plan',
    };

    if (mongoose.connection.readyState !== 1) {
      if (!store) {
        store = mockStores[0];
      }

      // Update store to pending_admin_approval now that fee is paid
      store.status = 'pending_admin_approval';
      store.enrollmentFeePaid = enrollmentFee;
      store.activePlan = plan || null;
      store.feePaidAt = new Date();
      store.paymentDetails = paymentDetails;
      store.planExpiresAt = new Date(Date.now() + planDurationDays * 86400000);

      const currentUser = mockUsers.find((u) => u._id === req.user._id);
      if (currentUser) {
        currentUser.role = 'vendor';
        currentUser.store = store;
      }

      await distributeFiveLevelReferralCommission({
        purchaserUserId: req.user._id,
        store,
        planAmount: enrollmentFee,
        planTitle: plan ? plan.title : 'Store Enrollment Plan',
        eventType: 'purchase',
        eventReferenceId: `store_init_${store._id}`,
      });

      try {
        await createNotification({
          role: 'admin',
          type: 'plan_activated',
          title: '🏪 New Store Plan Subscribed',
          message: `${req.user?.name || 'Merchant'} paid ₹${enrollmentFee} for "${plan?.title || 'Merchant Plan'}". Ready for verification.`,
          link: '/admin/vendors',
        });
        await createNotification({
          recipient: req.user._id,
          role: 'vendor',
          type: 'plan_activated',
          title: '💳 Plan Activated Successfully',
          message: `Your payment of ₹${enrollmentFee} for "${plan?.title || 'Merchant Plan'}" was received. Store setup is complete!`,
          link: '/vendor/dashboard',
        });
      } catch (_) {}

      return res.status(200).json({
        success: true,
        message: 'Enrollment fee paid successfully! Your application has been submitted for Admin approval.',
        store,
        paymentDetails,
      });
    }

    // Live MongoDB Branch
    if (!store) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    const nowPaid = new Date();
    const planExpiresAt = new Date(nowPaid.getTime() + planDurationDays * 86400000);
    store.status = 'pending_admin_approval';
    store.enrollmentFeePaid = enrollmentFee;
    if (plan) {
      store.activePlan = plan._id;
      store.purchasedPlanSnapshot = buildPlanSnapshot(plan, nowPaid, planExpiresAt);
    }
    store.feePaidAt = nowPaid;
    store.paymentDetails = paymentDetails;
    store.planExpiresAt = planExpiresAt;
    await store.save();

    await Subscription.create({
      vendor: req.user._id,
      store: store._id,
      plan: plan ? plan._id : null,
      planSnapshot: plan ? buildPlanSnapshot(plan, nowPaid, planExpiresAt) : undefined,
      amountPaid: enrollmentFee,
      razorpayOrderId: resolvedOrderId || '',
      razorpayPaymentId: resolvedPaymentId || '',
      startDate: nowPaid,
      endDate: planExpiresAt,
      status: 'pending_admin_approval',
      referralCodeUsed: store.referralCodeUsed || null,
    });

    // Credit 5-level referral commission (8%, 6%, 3%, 2%, 1%) on initial plan purchase
    await distributeFiveLevelReferralCommission({
      purchaserUserId: req.user._id,
      store,
      planAmount: enrollmentFee,
      planTitle: plan ? plan.title : 'Store Enrollment Plan',
      eventType: 'purchase',
      eventReferenceId: `store_init_${store._id}`,
    });

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { role: req.user.role === 'admin' ? 'admin' : 'vendor', store: store._id },
      { new: true }
    ).populate('store');

    const populatedStore = await Store.findById(store._id).populate('activePlan');

    try {
      await createNotification({
        role: 'admin',
        type: 'plan_activated',
        title: '🏪 New Store Plan Subscribed',
        message: `${req.user?.name || 'Merchant'} paid ₹${enrollmentFee} for "${plan?.title || 'Merchant Plan'}". Ready for verification.`,
        link: '/admin/vendors',
      });
      await createNotification({
        recipient: req.user._id,
        role: 'vendor',
        type: 'plan_activated',
        title: '💳 Plan Activated Successfully',
        message: `Your payment of ₹${enrollmentFee} for "${plan?.title || 'Merchant Plan'}" was received. Store setup is complete!`,
        link: '/vendor/dashboard',
      });
    } catch (_) {}

    res.status(200).json({
      success: true,
      message: 'Enrollment fee paid successfully! Your application has been submitted for Admin approval.',
      store: populatedStore,
      user: updatedUser,
      paymentDetails,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Register store after paying plan fee & process referral reward (Legacy)
// @route   POST /api/vendors/register-store
// @access  Private
exports.registerStoreWithPlan = async (req, res, next) => {
  try {
    const {
      storeName,
      description,
      category,
      phone,
      email,
      address,
      planId,
      referralCode,
      razorpayOrderId,
      razorpayPaymentId,
      bankDetails,
    } = req.body;

    if (mongoose.connection.readyState !== 1) {
      const plan = mockPlans.find((p) => p._id === planId) || mockPlans[0];
      const planDurationDays = Number(plan?.durationDays) || 90;
      const planExpiresAt = new Date(Date.now() + planDurationDays * 86400000);
      const newStore = {
        _id: `store_${Date.now()}`,
        vendor: req.user._id,
        storeName,
        description: description || '',
        category: category || 'General',
        phone: phone || req.user.phone,
        email: email || req.user.email,
        address: address || {},
        bankDetails: bankDetails || {},
        activePlan: plan,
        planExpiresAt,
        status: 'approved',
      };
      mockStores.push(newStore);

      // Check referral bonus
      let referralRewarded = false;
      if (referralCode && referralCode.trim() !== '') {
        const referringVendor = mockUsers.find(
          (u) => u.referralCode && u.referralCode.toUpperCase() === referralCode.trim().toUpperCase()
        );
        if (referringVendor) {
          referringVendor.walletBalance = (referringVendor.walletBalance || 0) + mockSettings.referralBonusAmount;
          mockTransactions.unshift({
            _id: `tx_${Date.now()}`,
            vendor: referringVendor._id,
            type: 'referral_bonus',
            amount: mockSettings.referralBonusAmount,
            description: `Referral reward for vendor registration of store "${storeName}"`,
            status: 'completed',
            balanceAfter: referringVendor.walletBalance,
            createdAt: new Date(),
          });
          referralRewarded = true;
        }
      }

      // Update current user
      const currentUser = mockUsers.find((u) => u._id === req.user._id);
      if (currentUser) {
        currentUser.role = 'vendor';
        currentUser.store = newStore;
        if (!currentUser.referralCode) {
          currentUser.referralCode = `VEND-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
        }
      }

      return res.status(201).json({
        success: true,
        message: 'Store successfully registered and plan activated!',
        store: newStore,
        user: currentUser || req.user,
        referralRewarded,
      });
    }

    // Live MongoDB Branch
    const plan = await Plan.findById(planId);
    if (!plan) {
      return res.status(404).json({ success: false, message: 'Subscription plan not found' });
    }

    const planDurationDays = Number(plan.durationDays) || 90;
    const planExpiresAt = new Date(Date.now() + planDurationDays * 86400000);

    const store = await Store.create({
      vendor: req.user._id,
      storeName,
      description: description || '',
      category: category || 'General',
      phone: phone || req.user.phone,
      email: email || req.user.email,
      address: address || {},
      bankDetails: bankDetails || {},
      activePlan: plan._id,
      purchasedPlanSnapshot: buildPlanSnapshot(plan, new Date(), planExpiresAt),
      planExpiresAt,
      status: 'approved',
    });

    await Subscription.create({
      vendor: req.user._id,
      store: store._id,
      plan: plan._id,
      planSnapshot: buildPlanSnapshot(plan, new Date(), planExpiresAt),
      amountPaid: plan.price,
      razorpayOrderId: razorpayOrderId || '',
      razorpayPaymentId: razorpayPaymentId || '',
      startDate: new Date(),
      endDate: planExpiresAt,
      status: 'active',
      referralCodeUsed: referralCode || null,
    });

    const updateData = {
      role: req.user.role === 'admin' ? 'admin' : 'vendor',
      store: store._id,
    };

    if (!req.user.referralCode) {
      updateData.referralCode = `VEND-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    }

    const updatedUser = await User.findByIdAndUpdate(req.user._id, updateData, { new: true }).populate('store');
    if (referralCode && referralCode.trim() !== '') {
      await linkVendorReferrerIfNeeded(req.user._id, referralCode);
    }

    const commissionResult = await distributeFiveLevelReferralCommission({
      purchaserUserId: req.user._id,
      store,
      planAmount: plan.price,
      planTitle: plan.title,
      eventType: 'purchase',
      eventReferenceId: `store_init_${store._id}`,
    });
    const referralRewarded = commissionResult.distributedCount > 0;

    res.status(201).json({
      success: true,
      message: 'Store successfully registered and plan activated!',
      store,
      user: updatedUser,
      referralRewarded: !!referringVendor,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get vendor's store profile
// @route   GET /api/vendors/my-store
// @access  Private (Vendor)
exports.getVendorStore = async (req, res, next) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      const store = mockStores[0];
      return res.status(200).json({
        success: true,
        store,
        isPlanActive: true,
        daysRemaining: 85,
      });
    }

    let store = await Store.findOne({ vendor: req.user._id }).populate('activePlan');
    if (!store && req.user.store) {
      store = await Store.findById(req.user.store).populate('activePlan');
    }

    if (!store) {
      // Auto-create store for this vendor
      store = await Store.create({
        vendor: req.user._id,
        storeName: `${req.user.name}'s Official Store`,
        category: 'Electronics',
        description: 'Verified merchant store on SR Multi-Vendor Marketplace',
        phone: req.user.phone || '+91 98765 43210',
        email: req.user.email,
        status: 'active',
        planExpiresAt: new Date(Date.now() + 180 * 86400000),
      });
      await User.findByIdAndUpdate(req.user._id, { store: store._id });
    }

    const isPlanActive = store.planExpiresAt && new Date(store.planExpiresAt) > new Date();
    const daysRemaining = store.planExpiresAt
      ? Math.max(0, Math.ceil((new Date(store.planExpiresAt) - new Date()) / (1000 * 60 * 60 * 24)))
      : 0;

    res.status(200).json({
      success: true,
      store,
      isPlanActive,
      daysRemaining,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Update store profile
// @route   PUT /api/vendors/my-store
// @access  Private (Vendor)
exports.updateStore = async (req, res, next) => {
  try {
    const { storeName, category, description, phone, email, address, logo, banner, bankDetails } = req.body;

    if (mongoose.connection.readyState !== 1) {
      const store = mockStores[0];
      if (storeName !== undefined) store.storeName = storeName;
      if (category !== undefined) store.category = category;
      if (description !== undefined) store.description = description;
      if (phone !== undefined) store.phone = phone;
      if (email !== undefined) store.email = email;
      if (address !== undefined) store.address = address;
      if (bankDetails !== undefined) store.bankDetails = bankDetails;
      if (logo) store.logo = logo;
      if (banner) store.banner = banner;
      return res.status(200).json({ success: true, store });
    }

    const storeRefId = req.user.store?._id || req.user.store;
    const filter = storeRefId
      ? { $or: [{ vendor: req.user._id }, { _id: storeRefId }] }
      : { vendor: req.user._id };

    const store = await Store.findOne(filter);
    if (!store) {
      return res.status(404).json({ success: false, message: 'Store profile not found for this vendor.' });
    }

    if (storeName !== undefined && String(storeName).trim()) {
      const trimmedName = String(storeName).trim();
      if (trimmedName !== store.storeName) {
        store.storeName = trimmedName;
        store.slug = undefined;
      }
    }
    if (description !== undefined) store.description = description;
    if (phone !== undefined && String(phone).trim()) store.phone = String(phone).trim();
    if (email !== undefined) store.email = email;
    if (category) store.category = category;
    if (address !== undefined && address && typeof address === 'object') {
      const existingAddress = store.address?.toObject ? store.address.toObject() : store.address || {};
      store.address = { ...existingAddress, ...address };
      store.markModified('address');
    }
    if (bankDetails !== undefined && bankDetails && typeof bankDetails === 'object') {
      const existingBank = store.bankDetails?.toObject ? store.bankDetails.toObject() : store.bankDetails || {};
      store.bankDetails = { ...existingBank, ...bankDetails };
      store.markModified('bankDetails');
    }
    if (logo) store.logo = logo;
    if (banner) store.banner = banner;

    await store.save();
    await store.populate('activePlan');

    // Sync basic vendor phone on User when updated
    if (phone !== undefined && String(phone).trim() && store.vendor) {
      await User.findByIdAndUpdate(store.vendor, { phone: String(phone).trim() }).catch(() => {});
    }

    res.status(200).json({ success: true, store });
  } catch (err) {
    next(err);
  }
};

// @desc    Get vendor wallet, referral stats & transaction history
// @route   GET /api/vendors/wallet
// @access  Private (Vendor)
exports.getWalletAndReferrals = async (req, res, next) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      const user = mockUsers.find((u) => u._id === req.user._id) || mockUsers[1];
      const network = await getFiveLevelNetworkSummary(user._id);
      return res.status(200).json({
        success: true,
        walletBalance: user.walletBalance || 2500,
        referralCode: user.referralCode || 'VEND-ARJUN1',
        referralBonusPerStore: mockSettings.referralBonusAmount,
        commissionRates: network.commissionRates,
        levelsSummary: network.levelsSummary,
        directReferralsCount: network.directReferralsCount,
        totalNetworkReferrals: network.totalNetworkReferrals,
        totalReferralEarnings: network.totalReferralEarnings,
        totalReferrals: network.totalNetworkReferrals,
        referrals: network.referrals,
        transactions: mockTransactions.filter((t) => String(t.vendor) === String(user._id)),
      });
    }

    const user = await User.findById(req.user._id);
    const network = await getFiveLevelNetworkSummary(req.user._id);
    const transactions = await WalletTransaction.find({ vendor: req.user._id }).sort({ createdAt: -1 });
    const settings = await getSetting();

    res.status(200).json({
      success: true,
      walletBalance: user.walletBalance || 0,
      referralCode: user.referralCode,
      referralBonusPerStore: settings.referralBonusAmount,
      commissionRates: network.commissionRates,
      levelsSummary: network.levelsSummary,
      directReferralsCount: network.directReferralsCount,
      totalNetworkReferrals: network.totalNetworkReferrals,
      totalReferralEarnings: network.totalReferralEarnings,
      totalReferrals: network.totalNetworkReferrals,
      referrals: network.referrals,
      transactions,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Vendor requests settlement payout
// @route   POST /api/vendors/request-payout
// @access  Private (Vendor)
exports.requestPayout = async (req, res, next) => {
  try {
    const { amount, bankDetails } = req.body;

    if (mongoose.connection.readyState !== 1) {
      const user = mockUsers.find((u) => u._id === req.user._id) || mockUsers[1];
      user.walletBalance -= Number(amount);
      const newSettlement = {
        _id: `stl_${Date.now()}`,
        vendor: user,
        store: mockStores[0],
        amount: Number(amount),
        status: 'requested',
        bankDetails: bankDetails || mockStores[0].bankDetails,
        createdAt: new Date(),
      };
      mockSettlements.unshift(newSettlement);
      mockTransactions.unshift({
        _id: `tx_${Date.now()}`,
        vendor: user._id,
        type: 'settlement_payout',
        amount: -Number(amount),
        description: `Settlement payout request #${newSettlement._id.substring(0, 8)}`,
        status: 'pending',
        balanceAfter: user.walletBalance,
        createdAt: new Date(),
      });

      try {
        await createNotification({
          recipient: null,
          role: 'admin',
          type: 'settlement_payout',
          title: '💸 New Vendor Withdrawal Request',
          message: `${user.name || 'Vendor'} requested a bank settlement payout of ₹${Number(amount).toLocaleString('en-IN')}.`,
          link: '/admin/settlements',
          metadata: { settlementId: newSettlement._id, amount: Number(amount) },
        });
      } catch (_) {}

      return res.status(201).json({
        success: true,
        message: 'Settlement payout request submitted successfully.',
        settlement: newSettlement,
        remainingBalance: user.walletBalance,
      });
    }

    const user = await User.findById(req.user._id);
    const store = await Store.findOne({ vendor: req.user._id });

    if (!store) {
      return res.status(400).json({ success: false, message: 'Vendor store required' });
    }

    const settings = await getSetting();
    const minPayout = Math.min(settings.minWithdrawalAmount || 50, 50);

    if (!amount || amount < minPayout) {
      return res.status(400).json({
        success: false,
        message: `Minimum payout request is ₹${minPayout}`,
      });
    }

    if (user.walletBalance < amount) {
      return res.status(400).json({
        success: false,
        message: `Insufficient wallet balance. You have ₹${user.walletBalance}`,
      });
    }

    user.walletBalance -= amount;
    await user.save();

    const settlement = await Settlement.create({
      vendor: user._id,
      store: store._id,
      amount,
      status: 'requested',
      bankDetails: bankDetails || store.bankDetails,
    });

    await WalletTransaction.create({
      vendor: user._id,
      type: 'settlement_payout',
      amount: -amount,
      description: `Settlement payout request #${settlement._id.toString().substring(0, 8)}`,
      referenceId: settlement._id.toString(),
      status: 'pending',
      balanceAfter: user.walletBalance,
    });

    try {
      await createNotification({
        recipient: null,
        role: 'admin',
        type: 'settlement_payout',
        title: '💸 New Vendor Withdrawal Request',
        message: `${user.name || 'Vendor'} requested a bank settlement payout of ₹${Number(amount).toLocaleString('en-IN')}.`,
        link: '/admin/settlements',
        metadata: { settlementId: settlement._id, amount: Number(amount) },
      });
    } catch (_) {}

    res.status(201).json({
      success: true,
      message: 'Settlement payout request submitted successfully. Admin will process it shortly.',
      settlement,
      remainingBalance: user.walletBalance,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get all active, non-expired official stores for the public panel
// @route   GET /api/vendors/public-stores
// @access  Public
exports.getPublicStores = async (req, res, next) => {
  try {
    const now = new Date();

    if (mongoose.connection.readyState !== 1) {
      const activeStores = mockStores
        .filter((s) => (s.status === 'active' || s.status === 'approved') && (!s.planExpiresAt || new Date(s.planExpiresAt) > now))
        .map((s) => {
          const productCount = (mockProducts || []).filter(
            (p) => (p.store === s._id || p.store?._id === s._id)
          ).length;
          return {
            ...s,
            productCount,
          };
        });

      return res.status(200).json({
        success: true,
        count: activeStores.length,
        stores: activeStores,
      });
    }

    // Live MongoDB Branch
    const stores = await Store.find({
      status: 'active',
      $or: [
        { planExpiresAt: { $exists: false } },
        { planExpiresAt: null },
        { planExpiresAt: { $gt: now } },
      ],
    })
      .select('storeName slug description category logo banner phone email address rating numReviews planExpiresAt createdAt vendor')
      .populate('vendor', 'name email phone avatar role')
      .sort({ rating: -1, createdAt: -1 })
      .lean();

    // Attach product count for each active store (matching store or vendor)
    const storeIds = stores.map((s) => s._id);
    const vendorIds = stores.map((s) => s.vendor?._id || s.vendor).filter(Boolean);

    const productCounts = await Product.aggregate([
      {
        $match: {
          $or: [
            { store: { $in: storeIds } },
            { vendor: { $in: vendorIds } },
          ],
        },
      },
      {
        $group: {
          _id: { store: '$store', vendor: '$vendor' },
          count: { $sum: 1 },
        },
      },
    ]);

    const countMap = {};
    productCounts.forEach((pc) => {
      if (pc._id.store) {
        countMap[pc._id.store.toString()] = (countMap[pc._id.store.toString()] || 0) + pc.count;
      }
      if (pc._id.vendor) {
        countMap[pc._id.vendor.toString()] = (countMap[pc._id.vendor.toString()] || 0) + pc.count;
      }
    });

    const enrichedStores = stores.map((s) => {
      const sId = s._id.toString();
      const vId = (s.vendor?._id || s.vendor || '').toString();
      const computedSlug =
        s.slug ||
        String(s.storeName || '')
          .toLowerCase()
          .trim()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '');
      return {
        ...s,
        slug: computedSlug,
        productCount: countMap[sId] || (vId ? countMap[vId] : 0) || 0,
      };
    });

    res.status(200).json({
      success: true,
      count: enrichedStores.length,
      stores: enrichedStores,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get single public store profile and all its active products
// @route   GET /api/vendors/public-stores/:idOrSlug
// @access  Public
exports.getPublicStoreByIdOrSlug = async (req, res, next) => {
  try {
    const { idOrSlug } = req.params;
    const now = new Date();

    if (mongoose.connection.readyState !== 1) {
      const store = mockStores.find(
        (s) =>
          s._id === idOrSlug ||
          s.slug === idOrSlug ||
          s.vendor === idOrSlug ||
          s.vendor?._id === idOrSlug
      );
      if (!store || (store.status !== 'active' && store.status !== 'approved')) {
        return res.status(404).json({ success: false, message: 'Official store not found or currently inactive.' });
      }

      if (store.planExpiresAt && new Date(store.planExpiresAt) <= now) {
        return res.status(403).json({
          success: false,
          isExpired: true,
          message: 'This store subscription has expired and is temporarily hidden.',
        });
      }

      const vendorId = store.vendor?._id || store.vendor;
      const products = (mockProducts || []).filter(
        (p) =>
          (vendorId && (p.vendor === vendorId || p.vendor?._id === vendorId)) ||
          p.store === store._id ||
          p.store?._id === store._id
      );
      return res.status(200).json({
        success: true,
        store,
        products,
      });
    }

    const cleanParam = decodeURIComponent(String(idOrSlug || '')).trim();
    const toSlug = (val = '') =>
      String(val || '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');

    const isObjectId = mongoose.Types.ObjectId.isValid(cleanParam);
    let store;
    if (isObjectId) {
      // Find store by Vendor ID OR Store _id
      store = await Store.findOne({
        $or: [{ vendor: cleanParam }, { _id: cleanParam }],
        status: 'active',
      }).populate('vendor', 'name email phone avatar role');
    } else {
      const lowerSlug = cleanParam.toLowerCase();
      store = await Store.findOne({
        slug: lowerSlug,
        status: 'active',
      }).populate('vendor', 'name email phone avatar role');

      if (!store) {
        // Fallback: match normalized storeName or legacy slug
        const activeList = await Store.find({ status: 'active' }).populate(
          'vendor',
          'name email phone avatar role'
        );
        store =
          activeList.find(
            (s) =>
              toSlug(s.storeName) === lowerSlug ||
              toSlug(s.slug) === lowerSlug
          ) || null;
      }
    }

    if (!store) {
      return res.status(404).json({ success: false, message: 'Official store not found or currently inactive.' });
    }

    if (store.planExpiresAt && new Date(store.planExpiresAt) <= now) {
      return res.status(403).json({
        success: false,
        isExpired: true,
        message: 'This store subscription has expired and is temporarily hidden from the public panel.',
      });
    }

    // Show ONLY this vendor's products
    const vendorId = store.vendor?._id || store.vendor;
    const products = await Product.find({
      $or: [{ vendor: vendorId }, { store: store._id }],
    })
      .select('-csvData -seoDescription')
      .populate('store', 'storeName logo rating numReviews')
      .populate('vendor', 'name role')
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      store,
      products,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Vendor renews their store subscription plan
// @route   POST /api/vendors/renew-plan
// @access  Private (Vendor / Admin)
exports.renewPlanSubscription = async (req, res, next) => {
  try {
    const { planId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;

    if (!planId) {
      return res.status(400).json({ success: false, message: 'Please select a plan to renew' });
    }

    let plan;
    if (mongoose.connection.readyState !== 1) {
      plan = mockPlans.find((p) => p._id === planId) || mockPlans[0];
    } else {
      plan = await Plan.findById(planId);
    }

    if (!plan) {
      return res.status(404).json({ success: false, message: 'Selected plan not found' });
    }

    const planDurationDays = plan.durationDays || 90;
    const renewalFee = plan.price;

    let store = mongoose.connection.readyState === 1
      ? await Store.findOne({ vendor: req.user._id })
      : mockStores.find((s) => s.vendor === req.user._id || s.vendor?._id === req.user._id);

    if (!store) {
      return res.status(404).json({ success: false, message: 'Store not found for this account' });
    }

    const now = new Date();
    let currentExpires = store.planExpiresAt ? new Date(store.planExpiresAt) : now;
    // If already expired, start from now; if still valid, extend from current expiry date
    const baseDate = currentExpires > now ? currentExpires : now;
    const newExpiresAt = new Date(baseDate.getTime() + planDurationDays * 86400000);

    const paymentDetails = {
      razorpayOrderId: razorpayOrderId || '',
      razorpayPaymentId: razorpayPaymentId || '',
      razorpaySignature: razorpaySignature || '',
      paidAt: now,
      amount: renewalFee,
      planId: plan._id,
      planTitle: plan.title,
    };

    if (mongoose.connection.readyState !== 1) {
      store.status = 'active';
      store.activePlan = plan;
      store.planExpiresAt = newExpiresAt;
      store.paymentDetails = paymentDetails;

      await distributeFiveLevelReferralCommission({
        purchaserUserId: req.user._id,
        store,
        planAmount: renewalFee,
        planTitle: plan.title,
        eventType: 'renewal',
        eventReferenceId: `plan_renewal_${razorpayPaymentId || Date.now()}`,
      });

      return res.status(200).json({
        success: true,
        message: `Plan renewed successfully! Your store is active until ${newExpiresAt.toLocaleDateString('en-IN')}`,
        store,
        daysRemaining: Math.ceil((newExpiresAt - now) / 86400000),
      });
    }

    // Idempotency guard when Razorpay payment ID is supplied
    if (razorpayPaymentId) {
      const existingRenewalSub = await Subscription.findOne({ razorpayPaymentId });
      if (existingRenewalSub) {
        const existingStore = await Store.findById(store._id).populate('activePlan');
        return res.status(200).json({
          success: true,
          alreadySaved: true,
          message: 'Plan renewal already verified and applied.',
          store: existingStore,
          daysRemaining: existingStore?.planExpiresAt
            ? Math.max(0, Math.ceil((new Date(existingStore.planExpiresAt) - now) / 86400000))
            : 0,
        });
      }
    }

    if (razorpayOrderId || razorpayPaymentId) {
      const verification = await verifyRazorpayPayment({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature,
      });
      if (!verification.verified) {
        return res.status(400).json({
          success: false,
          message: 'Razorpay renewal payment verification failed.',
        });
      }
    }

    // Live MongoDB Branch
    store.status = 'active';
    store.activePlan = plan._id;
    store.purchasedPlanSnapshot = buildPlanSnapshot(plan, now, newExpiresAt);
    store.planExpiresAt = newExpiresAt;
    store.paymentDetails = paymentDetails;
    await store.save();

    const renewalSub = await Subscription.create({
      vendor: req.user._id,
      store: store._id,
      plan: plan._id,
      planSnapshot: buildPlanSnapshot(plan, now, newExpiresAt),
      amountPaid: renewalFee,
      razorpayOrderId: razorpayOrderId || '',
      razorpayPaymentId: razorpayPaymentId || '',
      startDate: now,
      endDate: newExpiresAt,
      status: 'active',
    });

    // Credit 5-level referral commission (8%, 6%, 3%, 2%, 1%) on EVERY plan renewal
    await distributeFiveLevelReferralCommission({
      purchaserUserId: req.user._id,
      store,
      planAmount: renewalFee,
      planTitle: plan.title,
      eventType: 'renewal',
      eventReferenceId: `plan_renewal_${renewalSub._id}`,
    });

    const populatedStore = await Store.findById(store._id).populate('activePlan');

    try {
      await createNotification({
        role: 'admin',
        type: 'plan_activated',
        title: '🔄 Store Plan Renewed',
        message: `${req.user?.name || 'Merchant'} renewed "${plan?.title || 'Merchant Plan'}" for ₹${renewalFee}. Validity extended.`,
        link: '/admin/vendors',
      });
      await createNotification({
        recipient: req.user._id,
        role: 'vendor',
        type: 'plan_activated',
        title: '💳 Plan Renewed Successfully',
        message: `Your payment of ₹${renewalFee} for "${plan?.title || 'Merchant Plan'}" was received. Store is active until ${newExpiresAt.toLocaleDateString('en-IN')}!`,
        link: '/vendor/dashboard',
      });
    } catch (_) {}

    res.status(200).json({
      success: true,
      message: `Plan renewed successfully! Your store is active until ${newExpiresAt.toLocaleDateString('en-IN')}`,
      store: populatedStore,
      daysRemaining: Math.ceil((newExpiresAt - now) / 86400000),
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get real-time vendor metrics and analytics from database
// @route   GET /api/vendors/analytics
// @access  Private (Vendor)
exports.getVendorAnalytics = async (req, res, next) => {
  try {
    const Order = require('../models/Order');
    const Product = require('../models/Product');

    const vendorId = req.user._id;

    // 1. Get live vendor products
    const products = await Product.find({ vendor: vendorId }).select('title price countInStock category isFeatured rating numReviews createdAt');
    const totalProducts = products.length;
    const totalStock = products.reduce((sum, p) => sum + (p.countInStock || 0), 0);
    const featuredProductsCount = products.filter((p) => p.isFeatured).length;

    // 2. Get live orders containing vendor items
    const orders = await Order.find({ 'items.vendor': vendorId }).sort({ createdAt: -1 });

    let totalSales = 0;
    let deliveredOrdersCount = 0;
    let pendingOrdersCount = 0;
    let processingCount = 0;
    let shippedCount = 0;
    const recentOrders = [];

    // Daily revenue accumulation for last 7 days
    const daysMap = {};
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().split('T')[0];
      const dayLabel = dayNames[d.getDay()];
      daysMap[key] = { key, day: dayLabel, sales: 0, earnings: 0, orderCount: 0 };
    }

    orders.forEach((order) => {
      const vendorItems = (order.items || []).filter(
        (item) => item.vendor && item.vendor.toString() === vendorId.toString()
      );

      const orderVendorSubtotal = vendorItems.reduce(
        (acc, item) => acc + (item.price || 0) * (item.quantity || 1),
        0
      );

      totalSales += orderVendorSubtotal;

      const allDelivered = vendorItems.every((i) => i.deliveryStatus === 'Delivered');
      const anyShipped = vendorItems.some((i) => i.deliveryStatus === 'Shipped' || i.deliveryStatus === 'Out for Delivery');
      const anyProcessing = vendorItems.some((i) => i.deliveryStatus === 'Processing');

      if (allDelivered && vendorItems.length > 0) deliveredOrdersCount++;
      else if (anyShipped) shippedCount++;
      else if (anyProcessing) processingCount++;

      if (!allDelivered) pendingOrdersCount++;

      // Chart aggregation
      const orderDateKey = new Date(order.createdAt).toISOString().split('T')[0];
      if (daysMap[orderDateKey]) {
        daysMap[orderDateKey].sales += orderVendorSubtotal;
        daysMap[orderDateKey].earnings += Math.round(orderVendorSubtotal * 0.9);
        daysMap[orderDateKey].orderCount += 1;
      }

      if (recentOrders.length < 5 && vendorItems.length > 0) {
        recentOrders.push({
          _id: order._id,
          invoiceNumber: order.invoiceNumber,
          createdAt: order.createdAt,
          subtotal: orderVendorSubtotal,
          firstItemTitle: vendorItems[0]?.title || 'Product Item',
          firstItemImage: vendorItems[0]?.image || '',
          deliveryStatus: vendorItems[0]?.deliveryStatus || 'Processing',
          customerName: order.shippingAddress?.fullName || 'Customer',
          customerCity: order.shippingAddress?.city || '',
          customerState: order.shippingAddress?.state || '',
        });
      }
    });

    const settings = await getSetting();
    const commissionPercent = settings?.commissionRatePercent || 10;
    const myEarnings = Math.round(totalSales * ((100 - commissionPercent) / 100));

    // Get live 5-level vendor referrals & actual credited referral commissions
    const network = await getFiveLevelNetworkSummary(vendorId);
    const referralBonusEarned = network.totalReferralEarnings;

    const weeklyChart = Object.values(daysMap);

    res.status(200).json({
      success: true,
      stats: {
        totalSales,
        myEarnings,
        walletBalance: req.user.walletBalance || 0,
        totalProducts,
        totalStock,
        featuredProductsCount,
        totalOrders: orders.length,
        deliveredOrdersCount,
        pendingOrdersCount,
        processingCount,
        shippedCount,
        totalReferrals: network.totalNetworkReferrals,
        directReferralsCount: network.directReferralsCount,
        levelsSummary: network.levelsSummary,
        commissionRates: REFERRAL_LEVEL_RATES,
        referralBonusEarned,
        referralBonusPerStore: settings?.referralBonusAmount || 500,
        weeklyChart,
        recentOrders,
      },
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get admin dropshipped products available for vendor promotion with 50/50 profit margin split
// @route   GET /api/vendors/dropship-promotions
// @access  Private (Vendor / Admin)
exports.getDropshipPromotions = async (req, res, next) => {
  try {
    const vendorId = req.user._id;
    let products = [];

    if (mongoose.connection.readyState === 1) {
      products = await Product.find({
        $or: [
          { isDropshipped: true },
          { sourcePlatform: { $in: ['amazon', 'flipkart', 'meesho', 'deodap', 'other'] } },
        ],
      })
        .populate('store', 'storeName logo')
        .sort({ createdAt: -1 })
        .lean();
    } else {
      products = mockProducts.filter(
        (p) => p.isDropshipped || ['amazon', 'flipkart', 'meesho', 'deodap'].includes(p.sourcePlatform)
      );
    }

    const clientUrl = (
      req.headers.origin ||
      process.env.CLIENT_URL ||
      'https://srivenkateswaraindia.com'
    )
      .split(',')[0]
      .trim()
      .replace(/\/+$/, '');

    const mapped = products.map((p) => {
      const sellingPrice = p.discountPrice && p.discountPrice < p.price ? p.discountPrice : p.price;
      const sourcePrice = p.sourcePrice || 0;
      const totalMargin = sourcePrice > 0 ? Math.max(0, sellingPrice - sourcePrice) : 0;
      const vendorShare50 = Math.round(totalMargin * 0.5);
      const adminShare50 = totalMargin - vendorShare50;

      return {
        _id: p._id,
        title: p.title,
        images: p.images || [],
        category: p.category,
        price: p.price,
        discountPrice: p.discountPrice,
        sellingPrice,
        sourcePrice,
        sourcePlatform: p.sourcePlatform || 'deodap',
        sourceUrl: p.sourceUrl || '',
        totalMargin,
        vendorShare50,
        adminShare50,
        stock: p.stock,
        rating: p.rating || 4.8,
        promoLink: `${clientUrl}/products/${p._id}?refVendor=${vendorId}`,
      };
    });

    res.status(200).json({
      success: true,
      count: mapped.length,
      products: mapped,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get vendor's affiliate promotion performance and earned 50% profits
// @route   GET /api/vendors/my-promotions-stats
// @access  Private (Vendor)
exports.getMyPromotionStats = async (req, res, next) => {
  try {
    const vendorId = req.user._id;
    let totalSalesCount = 0;
    let totalProfitEarned = 0;
    let promotedOrders = [];

    if (mongoose.connection.readyState === 1) {
      const orders = await Order.find({ 'items.promotedByVendor': vendorId })
        .populate('customer', 'name email phone avatar')
        .sort({ createdAt: -1 })
        .lean();

      orders.forEach((ord) => {
        const myItems = (ord.items || []).filter(
          (i) => i.promotedByVendor && i.promotedByVendor.toString() === vendorId.toString()
        );

        myItems.forEach((item) => {
          totalSalesCount += item.quantity || 1;
          const share = item.vendorProfitShare || Math.round((item.profitMargin || 0) * 0.5);
          totalProfitEarned += share;

          promotedOrders.push({
            orderId: ord._id,
            invoiceNumber: ord.invoiceNumber,
            date: ord.createdAt,
            customerName: ord.customer?.name || ord.shippingAddress?.fullName || 'Customer',
            productTitle: item.title,
            productImage: item.image,
            sellingPrice: item.price,
            quantity: item.quantity,
            totalPrice: item.price * item.quantity,
            profitMargin: item.profitMargin || 0,
            vendorProfitShare: share,
            deliveryStatus: item.deliveryStatus || 'Processing',
            paymentStatus: ord.paymentStatus,
          });
        });
      });
    }

    res.status(200).json({
      success: true,
      totalSalesCount,
      totalProfitEarned,
      promotedOrders,
      walletBalance: req.user.walletBalance || 0,
    });
  } catch (err) {
    next(err);
  }
};

// ==========================================
// ADMIN CATALOG SOURCING FOR VENDORS
// ==========================================

// @desc    Vendor requests permission to list admin products
// @route   POST /api/vendors/request-catalog-access
// @access  Private (Vendor)
exports.requestCatalogAccess = async (req, res, next) => {
  try {
    let store = null;
    if (mongoose.connection.readyState === 1) {
      store = await Store.findOne({ vendor: req.user._id });
    } else {
      store = mockStores.find((s) => s.vendor === req.user._id || s.vendor?._id === req.user._id);
    }

    if (!store) {
      return res.status(404).json({ success: false, message: 'Active merchant store not found' });
    }

    if (store.adminCatalogAccess?.status === 'approved') {
      return res.status(200).json({
        success: true,
        message: 'You already have approved access to the Admin Catalog.',
        status: 'approved',
      });
    }

    if (!store.adminCatalogAccess) {
      store.adminCatalogAccess = {};
    }

    store.adminCatalogAccess.status = 'requested';
    store.adminCatalogAccess.requestedAt = new Date();
    store.adminCatalogAccess.adminNotes = '';

    if (mongoose.connection.readyState === 1) {
      await store.save();
    }

    // Notify Admin of new catalog access request
    try {
      await createNotification({
        role: 'admin',
        type: 'catalog_request',
        title: '📦 Vendor Requested Admin Catalog Access',
        message: `Store "${store.storeName}" (${req.user.name || 'Merchant'}) requested permission to source and list Admin Catalog products.`,
        link: `/admin/vendors?tab=catalog_requests`,
      });
    } catch (_) {}

    res.status(200).json({
      success: true,
      message: 'Catalog access request submitted to Admin for approval.',
      status: 'requested',
      store,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get Admin Catalog products available for approved vendors to source
// @route   GET /api/vendors/admin-catalog
// @access  Private (Vendor)
exports.getAdminCatalogForVendors = async (req, res, next) => {
  try {
    let store = null;
    if (mongoose.connection.readyState === 1) {
      store = await Store.findOne({ vendor: req.user._id });
    } else {
      store = mockStores.find((s) => s.vendor === req.user._id || s.vendor?._id === req.user._id);
    }

    if (!store) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    const accessStatus = store.adminCatalogAccess?.status || 'none';

    if (accessStatus !== 'approved') {
      return res.status(200).json({
        success: true,
        hasAccess: false,
        status: accessStatus,
        message: accessStatus === 'requested'
          ? 'Your request to access the Admin Catalog is pending Admin approval.'
          : 'You need Admin permission to source products from the Admin Catalog.',
        products: [],
      });
    }

    // Find admin user and admin store
    let adminProducts = [];
    let vendorSourcedMap = new Map();

    if (mongoose.connection.readyState === 1) {
      const adminUser = await User.findOne({ role: 'admin' });
      const adminStore = await Store.findOne({
        $or: [{ storeName: 'SR Marketplace' }, { storeName: 'Official Flagship Store' }],
      });

      const orConditions = [];
      if (adminUser) orConditions.push({ vendor: adminUser._id });
      if (adminStore) orConditions.push({ store: adminStore._id });
      orConditions.push({ sourceType: { $ne: 'admin_catalog' }, isDropshipped: true });

      adminProducts = await Product.find({
        $or: orConditions.length > 0 ? orConditions : [{ isDropshipped: true }],
      })
        .select('title description price discountPrice category stock images tags isFeatured vendorProductCode')
        .lean();

      // Find products already sourced by this vendor
      const existingSourced = await Product.find({
        store: store._id,
        isSourcedFromAdmin: true,
      })
        .select('sourceAdminProduct vendorProductCode')
        .lean();

      existingSourced.forEach((p) => {
        if (p.sourceAdminProduct) {
          vendorSourcedMap.set(p.sourceAdminProduct.toString(), p.vendorProductCode);
        }
      });
    } else {
      adminProducts = mockProducts.filter((p) => p.isDropshipped || p.sourcePlatform !== 'in_house');
    }

    const formattedProducts = adminProducts.map((p) => {
      const pIdStr = p._id.toString();
      const isAlreadySourced = vendorSourcedMap.has(pIdStr);
      const assignedCode = vendorSourcedMap.get(pIdStr) || '';

      return {
        _id: p._id,
        title: p.title,
        description: p.description,
        price: p.price, // FIXED PRICE - vendor must sell at this exact price
        discountPrice: p.discountPrice || 0,
        category: p.category,
        stock: p.stock,
        images: p.images,
        tags: p.tags,
        alreadySourced: isAlreadySourced,
        vendorProductCode: assignedCode,
        fulfillmentType: 'admin_central',
        sourceType: 'admin_catalog',
      };
    });

    res.status(200).json({
      success: true,
      hasAccess: true,
      status: 'approved',
      count: formattedProducts.length,
      products: formattedProducts,
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Approved vendor chooses an admin product to list in their store
// @route   POST /api/vendors/source-admin-product
// @access  Private (Vendor)
exports.sourceAdminProduct = async (req, res, next) => {
  try {
    const { adminProductId } = req.body;

    if (!adminProductId) {
      return res.status(400).json({ success: false, message: 'Please provide adminProductId' });
    }

    let store = null;
    if (mongoose.connection.readyState === 1) {
      store = await Store.findOne({ vendor: req.user._id });
    } else {
      store = mockStores.find((s) => s.vendor === req.user._id || s.vendor?._id === req.user._id);
    }

    if (!store) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    // Verify permission
    if (store.adminCatalogAccess?.status !== 'approved') {
      return res.status(403).json({
        success: false,
        message: 'Permission required: You must have an approved Admin Catalog request to source products.',
      });
    }

    // Check store subscription validity
    if (!store.planExpiresAt || new Date(store.planExpiresAt) < new Date()) {
      return res.status(403).json({
        success: false,
        message: 'Your store membership plan has expired. Please renew your plan to source products.',
      });
    }

    let adminProduct = null;
    if (mongoose.connection.readyState === 1) {
      adminProduct = await Product.findById(adminProductId);
    } else {
      adminProduct = mockProducts.find((p) => p._id === adminProductId);
    }

    if (!adminProduct) {
      return res.status(404).json({ success: false, message: 'Original admin product not found' });
    }

    // Check if vendor already sourced this product
    if (mongoose.connection.readyState === 1) {
      const existing = await Product.findOne({
        store: store._id,
        sourceAdminProduct: adminProduct._id,
      });

      if (existing) {
        return res.status(400).json({
          success: false,
          message: `This product is already listed in your store with code: ${existing.vendorProductCode}`,
          product: existing,
        });
      }
    }

    // Generate Vendor ID Prefix: VND{vendorIdLast6}-{adminProdLast6}
    const vendorPrefix = `VND${req.user._id.toString().slice(-6).toUpperCase()}`;
    const prodSuffix = adminProduct._id.toString().slice(-6).toUpperCase();
    const vendorProductCode = `${vendorPrefix}-${prodSuffix}`;

    // Create the vendor-scoped clone product
    // Strictly enforce: price = adminProduct.price (vendor cannot alter price!)
    let newProduct = null;
    if (mongoose.connection.readyState === 1) {
      newProduct = await Product.create({
        title: adminProduct.title,
        description: adminProduct.description,
        price: adminProduct.price, // FIXED PRICE set by admin
        discountPrice: adminProduct.discountPrice || 0,
        category: adminProduct.category,
        stock: adminProduct.stock || 10,
        images: adminProduct.images,
        tags: adminProduct.tags || [],
        vendor: req.user._id,
        store: store._id,
        sourceType: 'admin_catalog',
        fulfillmentType: 'admin_central', // Admin handles delivery!
        isSourcedFromAdmin: true,
        sourceAdminProduct: adminProduct._id,
        vendorProductCode,
        sku: adminProduct.sku || adminProduct.csvData?.sku || adminProduct.csvData?.['Variant SKU'] || '',
        deodapProductId: adminProduct.deodapProductId || '',
        deodapHandle: adminProduct.deodapHandle || '',
        sourceUrl: adminProduct.sourceUrl || '',
        sourcePrice: adminProduct.sourcePrice || adminProduct.costPrice || 0,
        costPrice: adminProduct.costPrice || adminProduct.sourcePrice || 0,
        sourcePlatform: adminProduct.sourcePlatform || 'deodap',
        isDropshipped: true,
        csvData: adminProduct.csvData || {},
        isFeatured: false,
        status: 'active',
      });
    } else {
      newProduct = {
        _id: 'mock_sourced_' + Date.now(),
        title: adminProduct.title,
        description: adminProduct.description,
        price: adminProduct.price,
        discountPrice: adminProduct.discountPrice || 0,
        category: adminProduct.category,
        stock: adminProduct.stock || 10,
        images: adminProduct.images,
        vendor: req.user._id,
        store: store._id,
        sourceType: 'admin_catalog',
        fulfillmentType: 'admin_central',
        isSourcedFromAdmin: true,
        sourceAdminProduct: adminProduct._id,
        vendorProductCode,
        sku: adminProduct.sku || adminProduct.csvData?.sku || '',
        deodapProductId: adminProduct.deodapProductId || '',
        sourceUrl: adminProduct.sourceUrl || '',
        sourcePrice: adminProduct.sourcePrice || 0,
        sourcePlatform: adminProduct.sourcePlatform || 'deodap',
        isDropshipped: true,
        status: 'active',
      };
      mockProducts.unshift(newProduct);
    }

    res.status(201).json({
      success: true,
      message: `Product successfully added to ${store.storeName} with product code ${vendorProductCode}!`,
      product: newProduct,
      vendorProductCode,
    });
  } catch (err) {
    next(err);
  }
};


