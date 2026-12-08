const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema({
  product: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true,
  },
  title: {
    type: String,
    required: true,
  },
  price: {
    type: Number,
    required: true,
  },
  quantity: {
    type: Number,
    required: true,
    min: 1,
  },
  image: {
    type: String,
    default: '',
  },
  vendor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  store: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Store',
    required: true,
  },
  deliveryStatus: {
    type: String,
    enum: ['Processing', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'],
    default: 'Processing',
  },
  trackingNumber: {
    type: String,
    default: '',
  },
  courierName: {
    type: String,
    default: '',
  },
  deliveredAt: {
    type: Date,
    default: null,
  },
  vendorSettled: {
    type: Boolean,
    default: false,
  },
  // Multi-tier Fulfillment & Sourcing Architecture
  sourceType: {
    type: String,
    enum: ['vendor_own', 'admin_catalog', 'dropship'],
    default: 'vendor_own',
  },
  fulfillmentType: {
    type: String,
    enum: ['vendor_self', 'admin_central'],
    default: 'vendor_self',
  },
  sourceAdminProduct: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    default: null,
  },
  vendorProductCode: {
    type: String,
    default: '',
  },
  sku: {
    type: String,
    default: '',
  },
  // Dropshipping source & fulfillment tracking
  isDropshipped: {
    type: Boolean,
    default: false,
  },
  sourcePlatform: {
    type: String,
    enum: ['in_house', 'amazon', 'flipkart', 'meesho', 'deodap', 'admin_central', 'other'],
    default: 'in_house',
  },
  sourceUrl: {
    type: String,
    default: '',
  },
  sourcePrice: {
    type: Number,
    default: 0,
  },
  profitMargin: {
    type: Number,
    default: 0,
  },
  sourceOrderId: {
    type: String,
    default: '',
  },
  sourceTrackingNumber: {
    type: String,
    default: '',
  },
  fulfillmentStatus: {
    type: String,
    enum: ['unfulfilled', 'ordered_on_source', 'shipped_by_source', 'delivered_to_customer'],
    default: 'unfulfilled',
  },
  commissionEarned: {
    type: Number,
    default: 0,
  },
  // Vendor Affiliate Promotion (50/50 profit margin split)
  promotedByVendor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  promotedByStore: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Store',
    default: null,
  },
  isAffiliateSale: {
    type: Boolean,
    default: false,
  },
  vendorProfitShare: {
    type: Number,
    default: 0,
  },
  adminProfitShare: {
    type: Number,
    default: 0,
  },
});

const orderSchema = new mongoose.Schema(
  {
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    items: [orderItemSchema],
    totalAmount: {
      type: Number,
      required: true,
    },
    codFee: {
      type: Number,
      default: 0,
    },
    paymentStatus: {
      type: String,
      enum: ['pending', 'paid', 'failed'],
      default: 'paid',
    },
    paymentMethod: {
      type: String,
      default: 'Razorpay',
    },
    razorpayOrderId: {
      type: String,
      default: '',
      index: true,
    },
    razorpayPaymentId: {
      type: String,
      default: '',
      index: true,
    },
    razorpaySignature: {
      type: String,
      default: '',
    },
    shippingAddress: {
      fullName: { type: String, required: true },
      phone: { type: String, required: true },
      street: { type: String, required: true },
      city: { type: String, required: true },
      state: { type: String, required: true },
      zipCode: { type: String, required: true },
      country: { type: String, default: 'India' },
    },
    invoiceNumber: {
      type: String,
      unique: true,
    },
    invoiceUrl: {
      type: String,
      default: '',
    },
    courierName: {
      type: String,
      default: 'Delhivery Express Logistics',
    },
    trackingNumber: {
      type: String,
      default: '',
    },
    deliveryStatus: {
      type: String,
      enum: ['Processing', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'],
      default: 'Processing',
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
    estimatedDelivery: {
      type: Date,
      default: null,
    },
    trackingTimeline: [
      {
        status: { type: String, default: 'Order Placed' },
        title: { type: String, default: '' },
        description: { type: String, default: '' },
        location: { type: String, default: 'Fulfillment Center' },
        timestamp: { type: Date, default: Date.now },
      },
    ],
  },
  {
    timestamps: true,
  }
);

// Auto-generate invoice number and sync order-level delivery status before save
orderSchema.pre('save', function () {
  if (!this.invoiceNumber) {
    this.invoiceNumber = `INV-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
  }

  if (this.items && this.items.length > 0) {
    const allDelivered = this.items.every(
      (it) => it.deliveryStatus === 'Delivered' || it.fulfillmentStatus === 'delivered_to_customer'
    );
    if (allDelivered) {
      this.deliveryStatus = 'Delivered';
      if (!this.deliveredAt) this.deliveredAt = new Date();
    } else {
      const anyOut = this.items.some((it) => it.deliveryStatus === 'Out for Delivery');
      const anyShipped = this.items.some(
        (it) => it.deliveryStatus === 'Shipped' || it.fulfillmentStatus === 'shipped_by_source'
      );
      if (anyOut) {
        this.deliveryStatus = 'Out for Delivery';
      } else if (anyShipped) {
        this.deliveryStatus = 'Shipped';
      }
    }
  }
});

// Compound Indexes for Performance (Scaling past 10,000+ orders)
orderSchema.index({ 'items.vendor': 1, 'items.deliveryStatus': 1 });
orderSchema.index({ 'items.vendor': 1, createdAt: -1 });
orderSchema.index({ deliveryStatus: 1, createdAt: -1 });
orderSchema.index({ customer: 1, createdAt: -1 });

module.exports = mongoose.model('Order', orderSchema);
