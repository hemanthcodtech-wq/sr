const mongoose = require('mongoose');

const bannerSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      trim: true,
      default: '',
    },
    subtitle: {
      type: String,
      trim: true,
      default: '',
    },
    badge: {
      type: String,
      trim: true,
      default: '',
    },
    imageUrl: {
      type: String,
      required: [true, 'Banner image URL is required'],
      trim: true,
    },
    s3Key: {
      type: String,
      default: '',
      trim: true,
    },
    cloudinaryId: {
      type: String,
      default: '',
      trim: true,
    },
    link: {
      type: String,
      trim: true,
      default: '/products',
    },
    ctaText: {
      type: String,
      trim: true,
      default: 'Shop Now',
    },
    order: {
      type: Number,
      default: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    theme: {
      type: String,
      enum: ['gold', 'blue', 'emerald', 'rose', 'dark', 'custom'],
      default: 'gold',
    },
    vendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    store: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Store',
      default: null,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

bannerSchema.index({ isActive: 1, order: 1 });
bannerSchema.index({ vendor: 1, isActive: 1, order: 1 });
bannerSchema.index({ store: 1, isActive: 1, order: 1 });

module.exports = mongoose.model('Banner', bannerSchema);

