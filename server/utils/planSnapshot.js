/**
 * Shared helpers to freeze purchased plan terms onto Store / Subscription documents
 * so existing subscribers retain full access and benefits even if a Plan is later
 * edited or deleted by Admin.
 */
const buildPlanSnapshot = (plan, purchasedAt = null, expiresAt = null) => {
  if (!plan) return null;
  return {
    planId: plan._id || plan.planId || null,
    title: plan.title || 'Merchant Plan',
    price: Number(plan.price) || 0,
    durationDays: Number(plan.durationDays) || 365,
    productLimit: Number(plan.productLimit) || 500,
    features: Array.isArray(plan.features) ? [...plan.features] : [],
    badge: plan.badge || '',
    purchasedAt: purchasedAt || new Date(),
    expiresAt: expiresAt || null,
  };
};

const getEffectiveStorePlan = (store) => {
  if (!store) return null;
  if (store.purchasedPlanSnapshot && store.purchasedPlanSnapshot.title) {
    return {
      ...store.purchasedPlanSnapshot,
      _id:
        store.purchasedPlanSnapshot.planId ||
        (store.activePlan && typeof store.activePlan === 'object'
          ? store.activePlan._id
          : store.activePlan) ||
        null,
      isPurchasedSnapshot: true,
    };
  }
  return store.activePlan || null;
};

const snapshotPlanForExistingBuyers = async (plan) => {
  if (!plan || !plan._id) return;
  const Store = require('../models/Store');
  const Subscription = require('../models/Subscription');

  const affectedStores = await Store.find({ activePlan: plan._id });
  for (const store of affectedStores) {
    const hasPurchased =
      (store.enrollmentFeePaid || 0) > 0 ||
      Boolean(store.feePaidAt) ||
      ['active', 'pending_admin_approval'].includes(store.status);

    if (hasPurchased && (!store.purchasedPlanSnapshot || !store.purchasedPlanSnapshot.title)) {
      store.purchasedPlanSnapshot = buildPlanSnapshot(
        plan,
        store.feePaidAt || store.approvedAt || store.createdAt || new Date(),
        store.planExpiresAt || null
      );
      await store.save();
    }
  }

  const affectedSubs = await Subscription.find({ plan: plan._id });
  for (const sub of affectedSubs) {
    if (!sub.planSnapshot || !sub.planSnapshot.title) {
      sub.planSnapshot = buildPlanSnapshot(
        plan,
        sub.startDate || sub.createdAt || new Date(),
        sub.endDate || null
      );
      await sub.save();
    }
  }
};

module.exports = {
  buildPlanSnapshot,
  getEffectiveStorePlan,
  snapshotPlanForExistingBuyers,
};
