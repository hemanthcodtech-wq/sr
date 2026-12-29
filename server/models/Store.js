const mongoose = require('mongoose');

const storeSchema = new mongoose.Schema(
  {
    vendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    storeName: {
      type: String,
      required: [true, 'Please add a store name'],
      trim: true,
    },
    slug: {
      type: String,
      trim: true,
      lowercase: true,
    },
    description: {
      type: String,
      default: '',
    },
    category: {
      type: String,
      default: 'General',
    },
    logo: {
      type: String,
      default: 'https://images.unsplash.com/photo-1544717305-2782549b5136?w=300&auto=format&fit=crop&q=80',
    },
    banner: {
      type: String,
      default: 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1200&auto=format&fit=crop&q=80',
    },
    phone: {
      type: String,
      required: [true, 'Please provide business phone number'],
    },
    email: {
      type: String,
      trim: true,
    },
    address: {
      street: { type: String, default: '' },
      landmark: { type: String, default: '' },
      city: { type: String, default: '' },
      state: { type: String, default: '' },
      zipCode: { type: String, default: '' },
      country: { type: String, default: 'India' },
    },
    status: {
      type: String,
      enum: ['pending_payment', 'pending_admin_approval', 'approved_pending_payment', 'active', 'rejected', 'suspended'],
      default: 'pending_payment',
    },
    adminNotes: {
      type: String,
      default: '',
    },
    feePaidAt: {
      type: Date,
      default: null,
    },
    paymentDetails: {
      type: Object,
      default: {},
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    approvalEmailSent: {
      type: Boolean,
      default: false,
    },
    documents: {
      aadhaarNumber: { type: String, default: '' },
      aadhaarDocument: { type: String, default: '' },
      panNumber: { type: String, default: '' },
      panDocument: { type: String, default: '' },
      gstNumber: { type: String, default: '' },
      gstDocument: { type: String, default: '' },
    },
    referralCodeUsed: {
      type: String,
      default: '',
    },
    referralBonusCredited: {
      type: Boolean,
      default: false,
    },
    enrollmentFeePaid: {
      type: Number,
      default: 0,
    },
    activePlan: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Plan',
      default: null,
    },
    purchasedPlanSnapshot: {
      planId: { type: mongoose.Schema.Types.ObjectId, default: null },
      title: { type: String, default: '' },
      price: { type: Number, default: 0 },
      durationDays: { type: Number, default: 365 },
      productLimit: { type: Number, default: 500 },
      features: [{ type: String }],
      badge: { type: String, default: '' },
      purchasedAt: { type: Date, default: null },
      expiresAt: { type: Date, default: null },
    },
    planExpiresAt: {
      type: Date,
      default: null,
    },
    expiryReminderSentAt: {
      type: Date,
      default: null,
    },
    planExpiredNotificationSentAt: {
      type: Date,
      default: null,
    },
    // Admin Catalog Sourcing Permission
    adminCatalogAccess: {
      status: {
        type: String,
        enum: ['none', 'requested', 'approved', 'rejected'],
        default: 'none',
      },
      requestedAt: { type: Date, default: null },
      approvedAt: { type: Date, default: null },
      adminNotes: { type: String, default: '' },
    },
    // Official Plan & Membership Tax Invoice record
    membershipInvoice: {
      invoiceNumber: { type: String, default: '' },
      invoiceDate: { type: Date, default: null },
      amount: { type: Number, default: 0 },
      planTitle: { type: String, default: '' },
      paymentId: { type: String, default: '' },
      invoiceUrl: { type: String, default: '' },
    },
    bankDetails: {
      accountHolder: { type: String, default: '' },
      accountNumber: { type: String, default: '' },
      ifscCode: { type: String, default: '' },
      bankName: { type: String, default: '' },
      upiId: { type: String, default: '' },
    },
    rating: {
      type: Number,
      default: 5.0,
    },
    numReviews: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

// Auto-generate clean URL slug from storeName (appending suffix only if another store uses it)
storeSchema.pre('save', async function () {
  if (this.isModified('storeName') || !this.slug) {
    const baseSlug =
      String(this.storeName || 'store')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'store';

    const existing = await mongoose.model('Store').findOne({
      slug: baseSlug,
      _id: { $ne: this._id },
    });
    this.slug = existing ? `${baseSlug}-${this._id.toString().slice(-4)}` : baseSlug;
  }
});

// Cascade delete all products when a store is deleted
storeSchema.post('findOneAndDelete', async function (doc) {
  if (doc) {
    try {
      const Product = mongoose.model('Product');
      await Product.deleteMany({
        $or: [
          { store: doc._id },
          ...(doc.vendor ? [{ vendor: doc.vendor }] : []),
        ],
      });
    } catch (_) {}
  }
});

// Preserve purchased plan details in API responses even if the referenced Plan was edited or deleted
storeSchema.set('toJSON', {
  virtuals: true,
  transform: (_doc, ret) => {
    if (ret.purchasedPlanSnapshot && ret.purchasedPlanSnapshot.title) {
      const existingPlanId =
        ret.purchasedPlanSnapshot.planId ||
        (ret.activePlan && typeof ret.activePlan === 'object'
          ? ret.activePlan._id
          : ret.activePlan) ||
        null;

      ret.activePlan = {
        _id: existingPlanId,
        title: ret.purchasedPlanSnapshot.title,
        price: ret.purchasedPlanSnapshot.price,
        durationDays: ret.purchasedPlanSnapshot.durationDays,
        productLimit: ret.purchasedPlanSnapshot.productLimit,
        features: ret.purchasedPlanSnapshot.features || [],
        badge: ret.purchasedPlanSnapshot.badge || '',
        isPurchasedSnapshot: true,
      };
    }
    return ret;
  },
});

// Compound Indexes for Performance
storeSchema.index({ status: 1, rating: -1, createdAt: -1 });
storeSchema.index({ status: 1, planExpiresAt: 1 });
storeSchema.index({ slug: 1 });

module.exports = mongoose.model('Store', storeSchema);
