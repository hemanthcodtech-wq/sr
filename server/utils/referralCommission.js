const mongoose = require('mongoose');
const User = require('../models/User');
const Store = require('../models/Store');
const WalletTransaction = require('../models/WalletTransaction');
const { createNotification } = require('../controllers/notificationController');
const { sendEmail, getReferralRewardEmailTemplate } = require('./sendEmail');
const { mockUsers, mockStores, mockTransactions } = require('../config/mockStore');

// 5-Level Referral Commission Schedule (% of plan purchase or renewal fee)
const REFERRAL_LEVEL_RATES = [
  { level: 1, percentage: 8 },
  { level: 2, percentage: 6 },
  { level: 3, percentage: 3 },
  { level: 4, percentage: 2 },
  { level: 5, percentage: 1 },
];

const roundCurrency = (val) => Math.round((Number(val) || 0) * 100) / 100;

/**
 * Link a vendor's `referredBy` user via referralCode when missing (avoiding cycles/self-referral).
 */
const linkVendorReferrerIfNeeded = async (vendorUserOrId, referralCode) => {
  const cleanCode = referralCode ? String(referralCode).trim().toUpperCase() : '';
  if (!cleanCode) return null;

  const userId = vendorUserOrId?._id || vendorUserOrId;
  if (!userId) return null;

  if (mongoose.connection.readyState !== 1) {
    const user = mockUsers.find((u) => String(u._id) === String(userId));
    if (!user || user.referredBy) return user?.referredBy || null;
    const referrer = mockUsers.find(
      (u) =>
        u.referralCode &&
        u.referralCode.toUpperCase() === cleanCode &&
        String(u._id) !== String(userId)
    );
    if (referrer) {
      user.referredBy = referrer._id;
      return referrer._id;
    }
    return null;
  }

  const vendorUser = await User.findById(userId);
  if (!vendorUser || vendorUser.referredBy) return vendorUser?.referredBy || null;

  const referrer = await User.findOne({
    referralCode: cleanCode,
    _id: { $ne: vendorUser._id },
  });
  if (!referrer) return null;

  // Guard against creating a referral cycle
  let cursor = referrer;
  const seen = new Set([vendorUser._id.toString()]);
  let depth = 0;
  while (cursor && depth < 10) {
    const cid = cursor._id.toString();
    if (seen.has(cid)) return null;
    seen.add(cid);
    if (!cursor.referredBy) break;
    cursor = await User.findById(cursor.referredBy).select('_id referredBy');
    depth += 1;
  }

  vendorUser.referredBy = referrer._id;
  await vendorUser.save();
  return referrer._id;
};

/**
 * Resolve up to 5 upline referrers (Level 1 = direct, Level 2..5 = indirect).
 * Stops strictly after 5 levels. Supports unlimited branches & cycle protection.
 */
const getUplineChain = async (startUserId, maxLevels = 5) => {
  if (!startUserId) return [];

  const chain = [];
  const visited = new Set([String(startUserId)]);

  if (mongoose.connection.readyState !== 1) {
    let cur = mockUsers.find((u) => String(u._id) === String(startUserId));
    for (let level = 1; level <= maxLevels && cur; level += 1) {
      let parentId = cur.referredBy;
      if (!parentId) {
        const curStore = mockStores.find(
          (s) => String(s.vendor?._id || s.vendor) === String(cur._id)
        );
        const code = curStore?.referralCodeUsed?.trim().toUpperCase();
        if (code) {
          const found = mockUsers.find(
            (u) => u.referralCode && u.referralCode.toUpperCase() === code
          );
          if (found) parentId = found._id;
        }
      }
      if (!parentId || visited.has(String(parentId))) break;
      const parent = mockUsers.find((u) => String(u._id) === String(parentId));
      if (!parent) break;
      visited.add(String(parent._id));
      chain.push({ level, user: parent });
      cur = parent;
    }
    return chain;
  }

  let curUser = await User.findById(startUserId).select('_id referredBy');
  for (let level = 1; level <= maxLevels && curUser; level += 1) {
    let parent = null;

    if (curUser.referredBy) {
      parent = await User.findById(curUser.referredBy);
    }

    // Fallback to store.referralCodeUsed if User.referredBy wasn't linked at signup
    if (!parent) {
      const curStore = await Store.findOne({ vendor: curUser._id }).select('referralCodeUsed');
      const cleanCode = curStore?.referralCodeUsed
        ? String(curStore.referralCodeUsed).trim().toUpperCase()
        : '';
      if (cleanCode) {
        parent = await User.findOne({
          referralCode: cleanCode,
          _id: { $ne: curUser._id },
        });
      }
    }

    if (!parent) break;
    const pid = parent._id.toString();
    if (visited.has(pid)) break;

    visited.add(pid);
    chain.push({ level, user: parent });
    curUser = parent;
  }

  return chain;
};

/**
 * Distribute 5-level commissions (8%, 6%, 3%, 2%, 1%) across the upline when a vendor
 * purchases or renews a plan. Uses per-event idempotency keys (`${eventReferenceId}_L${level}`)
 * so duplicate submissions for the same payment never double-credit, while every new renewal
 * credits all eligible upline levels cleanly.
 */
const distributeFiveLevelReferralCommission = async ({
  purchaserUserId,
  store,
  planAmount,
  planTitle = 'Merchant Plan',
  eventType = 'purchase',
  eventReferenceId,
}) => {
  const feeAmount = Number(planAmount || 0);
  if (!purchaserUserId || feeAmount <= 0 || !eventReferenceId) {
    return { distributedCount: 0, totalDistributed: 0, payouts: [] };
  }

  // Ensure direct referral code from store is linked if user.referredBy is still unset
  if (store?.referralCodeUsed) {
    try {
      await linkVendorReferrerIfNeeded(purchaserUserId, store.referralCodeUsed);
    } catch (_) {}
  }

  const upline = await getUplineChain(purchaserUserId, REFERRAL_LEVEL_RATES.length);
  if (upline.length === 0) {
    return { distributedCount: 0, totalDistributed: 0, payouts: [] };
  }

  const storeName = store?.storeName || 'Merchant Store';
  const actionLabel = eventType === 'renewal' ? 'plan renewal' : 'plan purchase';
  const payouts = [];
  let totalDistributed = 0;

  for (const { level, user: referrer } of upline) {
    const rateSpec = REFERRAL_LEVEL_RATES[level - 1];
    if (!rateSpec) continue;

    const rate = rateSpec.percentage;
    const commission = roundCurrency((feeAmount * rate) / 100);
    if (commission <= 0) continue;

    const txRefId = `${eventReferenceId}_L${level}`;

    if (mongoose.connection.readyState !== 1) {
      const alreadyCredited = mockTransactions.some(
        (t) =>
          String(t.vendor) === String(referrer._id) &&
          t.type === 'referral_bonus' &&
          t.referenceId === txRefId
      );
      if (alreadyCredited) continue;

      referrer.walletBalance = roundCurrency((referrer.walletBalance || 0) + commission);
      mockTransactions.unshift({
        _id: `tx_${Date.now()}_L${level}`,
        vendor: referrer._id,
        type: 'referral_bonus',
        amount: commission,
        description: `Level ${level} (${rate}%) ${actionLabel} commission from "${storeName}" (${planTitle} - ₹${feeAmount})`,
        referenceId: txRefId,
        referralLevel: level,
        referralRate: rate,
        referredVendor: purchaserUserId,
        eventType,
        status: 'completed',
        balanceAfter: referrer.walletBalance,
        createdAt: new Date(),
      });

      totalDistributed = roundCurrency(totalDistributed + commission);
      payouts.push({ level, rate, referrerId: referrer._id, amount: commission });
      continue;
    }

    // Idempotency guard per payment & level
    const existingTx = await WalletTransaction.findOne({
      vendor: referrer._id,
      type: 'referral_bonus',
      referenceId: txRefId,
    });
    if (existingTx) continue;

    const updatedReferrer = await User.findByIdAndUpdate(
      referrer._id,
      { $inc: { walletBalance: commission } },
      { new: true }
    );
    if (!updatedReferrer) continue;

    const description = `Level ${level} (${rate}%) ${actionLabel} commission from "${storeName}" (${planTitle} - ₹${feeAmount})`;
    await WalletTransaction.create({
      vendor: referrer._id,
      type: 'referral_bonus',
      amount: commission,
      description,
      referenceId: txRefId,
      referralLevel: level,
      referralRate: rate,
      referredVendor: purchaserUserId,
      eventType,
      status: 'completed',
      balanceAfter: updatedReferrer.walletBalance,
    });

    totalDistributed = roundCurrency(totalDistributed + commission);
    payouts.push({ level, rate, referrerId: referrer._id, amount: commission });

    try {
      await createNotification({
        recipient: referrer._id,
        role: 'vendor',
        type: 'vendor_referral',
        title: `🤝 Level ${level} (${rate}%) Referral Commission Credited!`,
        message: `You earned ₹${commission.toLocaleString('en-IN')} (${rate}% of ₹${feeAmount}) from "${storeName}"'s ${actionLabel}.`,
        link: '/vendor/wallet',
        metadata: {
          storeId: store?._id,
          level,
          rate,
          eventType,
          amount: commission,
        },
      });
    } catch (_) {}

    if (referrer.email) {
      try {
        await sendEmail({
          to: referrer.email,
          subject: `🎉 Level ${level} (${rate}%) Referral Commission ₹${commission} Credited!`,
          text: `${description}. Your new wallet balance is ₹${updatedReferrer.walletBalance}.`,
          html: getReferralRewardEmailTemplate({
            referrerName: referrer.name || 'Partner',
            bonusAmount: commission,
            newWalletBalance: updatedReferrer.walletBalance,
            referredStoreName: `${storeName} (Level ${level} • ${rate}% ${eventType === 'renewal' ? 'Renewal' : 'Purchase'})`,
          }),
        });
      } catch (e) {
        console.warn('[Referral Email Error]', e.message);
      }
    }
  }

  if (store && payouts.length > 0 && !store.referralBonusCredited) {
    store.referralBonusCredited = true;
    if (typeof store.save === 'function' && mongoose.connection.readyState === 1) {
      try {
        await store.save();
      } catch (_) {}
    }
  }

  return {
    distributedCount: payouts.length,
    totalDistributed,
    payouts,
  };
};

/**
 * Build downline network summary across Levels 1-5 for a vendor's Wallet & Dashboard.
 */
const getFiveLevelNetworkSummary = async (rootUserId) => {
  const levelMap = new Map(
    REFERRAL_LEVEL_RATES.map((r) => [
      r.level,
      { level: r.level, percentage: r.percentage, referralCount: 0, totalEarned: 0 },
    ])
  );

  if (!rootUserId) {
    return {
      commissionRates: REFERRAL_LEVEL_RATES,
      levelsSummary: Array.from(levelMap.values()),
      referrals: [],
      directReferralsCount: 0,
      totalNetworkReferrals: 0,
      totalReferralEarnings: 0,
    };
  }

  const visited = new Set([String(rootUserId)]);
  const referralsList = [];

  if (mongoose.connection.readyState !== 1) {
    let frontier = [String(rootUserId)];
    for (let level = 1; level <= REFERRAL_LEVEL_RATES.length && frontier.length > 0; level += 1) {
      const nextFrontier = [];
      const matches = mockUsers.filter(
        (u) => u.referredBy && frontier.includes(String(u.referredBy)) && !visited.has(String(u._id))
      );
      for (const u of matches) {
        visited.add(String(u._id));
        nextFrontier.push(String(u._id));
        levelMap.get(level).referralCount += 1;
        referralsList.push({
          _id: u._id,
          name: u.name,
          email: u.email,
          createdAt: u.createdAt,
          level,
          percentage: REFERRAL_LEVEL_RATES[level - 1].percentage,
          store: typeof u.store === 'object' ? u.store : null,
          earnedFromVendor: 0,
        });
      }
      frontier = nextFrontier;
    }
  } else {
    const txs = await WalletTransaction.find({
      vendor: rootUserId,
      type: 'referral_bonus',
      status: 'completed',
    }).lean();

    const earnedByVendorId = {};
    let totalReferralEarnings = 0;

    for (const tx of txs) {
      const amt = Number(tx.amount || 0);
      totalReferralEarnings = roundCurrency(totalReferralEarnings + amt);
      if (tx.referralLevel && levelMap.has(tx.referralLevel)) {
        const entry = levelMap.get(tx.referralLevel);
        entry.totalEarned = roundCurrency(entry.totalEarned + amt);
      } else {
        // Legacy flat bonuses count toward Level 1 total
        const entry = levelMap.get(1);
        entry.totalEarned = roundCurrency(entry.totalEarned + amt);
      }
      if (tx.referredVendor) {
        const vid = tx.referredVendor.toString();
        earnedByVendorId[vid] = roundCurrency((earnedByVendorId[vid] || 0) + amt);
      }
    }

    let frontier = [rootUserId];
    for (let level = 1; level <= REFERRAL_LEVEL_RATES.length && frontier.length > 0; level += 1) {
      const children = await User.find({
        referredBy: { $in: frontier },
        _id: { $ne: rootUserId },
      })
        .select('name email createdAt store')
        .populate('store', 'storeName logo planExpiresAt activePlan purchasedPlanSnapshot status enrollmentFeePaid')
        .lean();

      const nextFrontier = [];
      for (const child of children) {
        const cid = child._id.toString();
        if (visited.has(cid)) continue;
        visited.add(cid);
        nextFrontier.push(child._id);
        levelMap.get(level).referralCount += 1;

        referralsList.push({
          _id: child._id,
          name: child.name,
          email: child.email,
          createdAt: child.createdAt,
          level,
          percentage: REFERRAL_LEVEL_RATES[level - 1].percentage,
          store: child.store || null,
          earnedFromVendor: earnedByVendorId[cid] || 0,
        });
      }
      frontier = nextFrontier;
    }

    return {
      commissionRates: REFERRAL_LEVEL_RATES,
      levelsSummary: Array.from(levelMap.values()),
      referrals: referralsList,
      directReferralsCount: levelMap.get(1).referralCount,
      totalNetworkReferrals: referralsList.length,
      totalReferralEarnings,
    };
  }

  return {
    commissionRates: REFERRAL_LEVEL_RATES,
    levelsSummary: Array.from(levelMap.values()),
    referrals: referralsList,
    directReferralsCount: levelMap.get(1).referralCount,
    totalNetworkReferrals: referralsList.length,
    totalReferralEarnings: 0,
  };
};

module.exports = {
  REFERRAL_LEVEL_RATES,
  linkVendorReferrerIfNeeded,
  getUplineChain,
  distributeFiveLevelReferralCommission,
  getFiveLevelNetworkSummary,
};
