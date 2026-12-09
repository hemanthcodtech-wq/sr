const dotenv = require('dotenv');
const path = require('path');

// Load environment variables from server/.env
dotenv.config({ path: path.join(__dirname, '../.env') });

const connectDB = require('../config/db');
const User = require('../models/User');
const Store = require('../models/Store');
const Plan = require('../models/Plan');
const Subscription = require('../models/Subscription');
const Product = require('../models/Product');
const { buildPlanSnapshot } = require('../utils/planSnapshot');

/**
 * Seeds a fully active, payment-waived Demo Vendor account with:
 * - Verified User (`role: 'vendor'`, email + password login ready)
 * - Active Membership Plan & 1-year `Subscription`
 * - Approved & Active `Store` with full Admin Dropship Catalog Access
 * - Sample vendor products (if the demo store currently has none)
 *
 * Usage:
 *   node seed/seedDemoVendor.js
 *   node seed/seedDemoVendor.js custom-vendor@example.com CustomPass@123
 * Or configure DEMO_VENDOR_EMAIL / DEMO_VENDOR_PASSWORD in server/.env.
 */
const seedDemoVendor = async () => {
  try {
    console.log('[Demo Vendor Seed] Connecting to MongoDB...');
    await connectDB();

    const demoEmail = (
      process.argv[2] ||
      process.env.DEMO_VENDOR_EMAIL ||
      'vendor.demo@srivenkateswaraindia.com'
    )
      .trim()
      .toLowerCase();
    const demoPassword =
      process.argv[3] || process.env.DEMO_VENDOR_PASSWORD || 'DemoVendor@123';

    // 1. Ensure an active Plan exists so store dashboard & invoice screens work seamlessly
    let activePlan = await Plan.findOne({ isActive: true }).sort({ price: -1 });
    if (!activePlan) {
      activePlan = await Plan.create({
        title: 'Enterprise Demo Annual Plan',
        price: 999,
        durationDays: 365,
        description: 'Full-access merchant membership plan with unlimited catalog sourcing and storefront.',
        features: [
          'Full Vendor Storefront & Product Management',
          'Central Wholesale & Dropship Catalog Sourcing',
          'Real-time Order & Settlement Tracking',
          'GST Membership & Tax Invoices',
        ],
        productLimit: 500,
        isActive: true,
        badge: 'Demo Plan',
      });
      console.log(`[Demo Vendor Seed] Created active plan: ${activePlan.title}`);
    }

    const planDurationDays = Number(activePlan.durationDays) || 365;
    const planFee = Number(activePlan.price) > 0 ? Number(activePlan.price) : 999;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + planDurationDays * 86400000);

    // 2. Create or update the Vendor User (User pre-save hook hashes password cleanly)
    let vendorUser = await User.findOne({ email: demoEmail }).select('+password');
    if (!vendorUser) {
      const codeOwner = await User.findOne({ referralCode: 'DEMOVENDOR' }).select('_id');
      const uniqueRefCode = codeOwner
        ? `DEMO-${Date.now().toString(36).toUpperCase().slice(-6)}`
        : 'DEMOVENDOR';

      vendorUser = new User({
        name: 'Venkateswara Demo Merchant',
        email: demoEmail,
        password: demoPassword,
        role: 'vendor',
        phone: '+91 98765 43211',
        referralCode: uniqueRefCode,
        walletBalance: 5000,
        emailVerified: true,
        address: 'Plot 42, Madhapur Tech Enclave, Hyderabad, Telangana - 500081',
      });
      await vendorUser.save();
      console.log(`[Demo Vendor Seed] Created vendor user: ${demoEmail}`);
    } else {
      vendorUser.role = 'vendor';
      vendorUser.emailVerified = true;
      const passwordMatches = await vendorUser.matchPassword(demoPassword);
      if (!passwordMatches) {
        vendorUser.password = demoPassword;
      }
      if (!vendorUser.referralCode) {
        vendorUser.referralCode = `DEMO-${vendorUser._id.toString().slice(-6).toUpperCase()}`;
      }
      await vendorUser.save();
      console.log(`[Demo Vendor Seed] Synced existing vendor user & password: ${demoEmail}`);
    }

    // 3. Create or update the Active Store (bypassing any Razorpay payment & approval hold)
    const demoPaymentId = `pay_demo_${vendorUser._id.toString().slice(-8)}`;
    const demoOrderId = `order_demo_${vendorUser._id.toString().slice(-8)}`;

    const storePayload = {
      vendor: vendorUser._id,
      storeName: 'Venkateswara Demo Enterprises',
      slug: 'venkateswara-demo-enterprises',
      description:
        'Verified demonstration merchant storefront showcasing self-listed & admin-sourced catalog capabilities without payment setup.',
      category: 'Electronics',
      phone: vendorUser.phone || '+91 98765 43211',
      email: demoEmail,
      address: {
        street: 'Plot 42, Madhapur Tech Enclave',
        city: 'Hyderabad',
        state: 'Telangana',
        zipCode: '500081',
        country: 'India',
      },
      status: 'active',
      adminNotes: 'Full vendor demo access provisioned directly via seedDemoVendor.js without payment.',
      feePaidAt: now,
      approvedAt: now,
      approvalEmailSent: true,
      enrollmentFeePaid: planFee,
      activePlan: activePlan._id,
      purchasedPlanSnapshot: buildPlanSnapshot(activePlan, now, expiresAt),
      planExpiresAt: expiresAt,
      paymentDetails: {
        razorpayOrderId: demoOrderId,
        razorpayPaymentId: demoPaymentId,
        razorpaySignature: 'demo_waived_payment',
        paidAt: now,
        amount: planFee,
        planId: activePlan._id,
        planTitle: activePlan.title,
        mode: 'demo_seed',
      },
      membershipInvoice: {
        invoiceNumber: `INV-DEMO-${now.getFullYear()}`,
        invoiceDate: now,
        amount: planFee,
        planTitle: activePlan.title,
        paymentId: demoPaymentId,
      },
      adminCatalogAccess: {
        status: 'approved',
        requestedAt: now,
        approvedAt: now,
        adminNotes: 'Auto-approved for complete client demo walkthrough',
      },
      documents: {
        aadhaarNumber: 'XXXX-XXXX-4321',
        panNumber: 'DEMOP1234K',
        gstNumber: '36DEMOP1234K1Z5',
      },
      bankDetails: {
        accountHolder: 'Venkateswara Demo Enterprises',
        accountNumber: '123456789012',
        ifscCode: 'SBIN0001234',
        bankName: 'State Bank of India',
        upiId: 'demovendor@sbi',
      },
    };

    let store = await Store.findOne({ vendor: vendorUser._id });
    if (!store) {
      store = await Store.create(storePayload);
      console.log(`[Demo Vendor Seed] Created active store: ${store.storeName}`);
    } else {
      Object.assign(store, storePayload);
      await store.save();
      console.log(`[Demo Vendor Seed] Updated store to active full-access status: ${store.storeName}`);
    }

    if (!vendorUser.store || vendorUser.store.toString() !== store._id.toString()) {
      vendorUser.store = store._id;
      await vendorUser.save();
    }

    // 4. Ensure an Active Subscription record exists
    const existingSub = await Subscription.findOne({
      vendor: vendorUser._id,
      store: store._id,
    });
    if (!existingSub) {
      await Subscription.create({
        vendor: vendorUser._id,
        store: store._id,
        plan: activePlan._id,
        amountPaid: planFee,
        razorpayOrderId: demoOrderId,
        razorpayPaymentId: demoPaymentId,
        startDate: now,
        endDate: expiresAt,
        status: 'active',
      });
    } else {
      existingSub.plan = activePlan._id;
      existingSub.amountPaid = planFee;
      existingSub.endDate = expiresAt;
      existingSub.status = 'active';
      await existingSub.save();
    }

    // 5. Seed 2 starter store products if this demo vendor has zero products yet
    const existingProductCount = await Product.countDocuments({
      $or: [{ vendor: vendorUser._id }, { store: store._id }],
    });
    if (existingProductCount === 0) {
      await Product.create([
        {
          title: 'Demo Wireless Ergonomic Mouse & Smart Desk Kit',
          description:
            'Sample active vendor product pre-loaded for client demonstration of inventory, pricing, and storefront listing.',
          price: 1299,
          discountPrice: 999,
          category: 'Electronics',
          stock: 40,
          images: ['https://images.unsplash.com/photo-1527864550417-7fd91fc51a46?w=800&auto=format&fit=crop&q=80'],
          vendor: vendorUser._id,
          store: store._id,
          sourceType: 'vendor_own',
          fulfillmentType: 'vendor_self',
          isFeatured: false,
        },
        {
          title: 'Demo Insulated Stainless Steel Travel Flask (1L)',
          description:
            'Sample home & kitchen SKU demonstrating active store catalog presentation and order readiness.',
          price: 799,
          discountPrice: 649,
          category: 'Home & Kitchen',
          stock: 35,
          images: ['https://images.unsplash.com/photo-1602143407151-7111542de6e8?w=800&auto=format&fit=crop&q=80'],
          vendor: vendorUser._id,
          store: store._id,
          sourceType: 'vendor_own',
          fulfillmentType: 'vendor_self',
          isFeatured: false,
        },
      ]);
      console.log('[Demo Vendor Seed] Added 2 starter demo products to store.');
    }

    console.log('\n======================================================');
    console.log(' DEMO VENDOR READY (FULL ACCESS • NO PAYMENT REQUIRED)');
    console.log('======================================================');
    console.log(` Login Page : /login`);
    console.log(` Vendor Home: /vendor/dashboard`);
    console.log(` Email      : ${demoEmail}`);
    console.log(` Password   : ${demoPassword}`);
    console.log(` Store      : ${store.storeName} (status: ${store.status})`);
    console.log(` Plan       : ${activePlan.title} (expires: ${expiresAt.toISOString().slice(0, 10)})`);
    console.log(` Catalog    : Admin Sourcing ${store.adminCatalogAccess?.status}`);
    console.log('======================================================\n');

    process.exit(0);
  } catch (err) {
    console.error('[Demo Vendor Seed] Failed:', err);
    process.exit(1);
  }
};

seedDemoVendor();
