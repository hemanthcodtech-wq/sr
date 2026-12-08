const Razorpay = require('razorpay');
const crypto = require('crypto');

const isRazorpayConfigured = () => {
  return Boolean(
    process.env.RAZORPAY_KEY_ID &&
      process.env.RAZORPAY_KEY_ID !== 'rzp_test_placeholder_key' &&
      process.env.RAZORPAY_KEY_SECRET &&
      process.env.RAZORPAY_KEY_SECRET !== 'rzp_test_placeholder_secret'
  );
};

const isLiveRazorpayMode = () => {
  return (
    isRazorpayConfigured() &&
    String(process.env.RAZORPAY_KEY_ID || '').startsWith('rzp_live_')
  );
};

let razorpayInstance = null;

if (isRazorpayConfigured()) {
  razorpayInstance = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
  });
}

/**
 * Create a Razorpay Order or simulated test order
 */
const createRazorpayOrder = async (amountInINR, receiptId, notes = {}) => {
  const amountInPaise = Math.round(amountInINR * 100);

  if (isRazorpayConfigured() && razorpayInstance) {
    try {
      const order = await razorpayInstance.orders.create({
        amount: amountInPaise,
        currency: 'INR',
        receipt: receiptId,
        notes,
      });
      return { isMock: false, order };
    } catch (err) {
      if (isLiveRazorpayMode() || process.env.NODE_ENV === 'production') {
        const apiMsg = err?.error?.description || err?.message || 'Razorpay order creation failed';
        throw new Error(`Razorpay live order creation failed: ${apiMsg}`);
      }
      console.warn('Real Razorpay API error, falling back to mock mode:', err.message);
    }
  }

  // Mock / Sandbox Order for local dev & testing
  const mockOrder = {
    id: `order_mock_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    entity: 'order',
    amount: amountInPaise,
    amount_paid: 0,
    amount_due: amountInPaise,
    currency: 'INR',
    receipt: receiptId,
    status: 'created',
    attempts: 0,
    notes,
    created_at: Math.floor(Date.now() / 1000),
  };

  return { isMock: true, order: mockOrder };
};

/**
 * Verify Razorpay payment signature
 */
const verifyRazorpaySignature = (orderId, paymentId, signature) => {
  if (orderId && String(orderId).startsWith('order_mock_')) {
    // Allow mock bypass only when not using live Razorpay keys
    return !isLiveRazorpayMode();
  }

  if (!isRazorpayConfigured()) {
    return process.env.NODE_ENV !== 'production';
  }

  if (!orderId || !paymentId || !signature) {
    return false;
  }

  try {
    const generatedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    const expectedBuf = Buffer.from(generatedSignature, 'utf8');
    const actualBuf = Buffer.from(String(signature), 'utf8');
    if (expectedBuf.length !== actualBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  } catch (err) {
    console.error('Signature verification error:', err);
    return false;
  }
};

/**
 * Server-side Razorpay API verification fallback (used for retries/recovery)
 */
const verifyRazorpayPaymentViaApi = async (orderId, paymentId) => {
  if (!isRazorpayConfigured() || !razorpayInstance) {
    return { verified: false, reason: 'Razorpay is not configured' };
  }

  try {
    if (paymentId) {
      const payment = await razorpayInstance.payments.fetch(paymentId);
      if (
        payment &&
        ['captured', 'authorized'].includes(payment.status) &&
        (!orderId || !payment.order_id || payment.order_id === orderId)
      ) {
        return {
          verified: true,
          payment,
          resolvedOrderId: payment.order_id || orderId || '',
          resolvedPaymentId: payment.id || paymentId,
        };
      }
    }

    if (orderId && !String(orderId).startsWith('order_mock_')) {
      const paymentsResp = await razorpayInstance.orders.fetchPayments(orderId);
      const items = paymentsResp?.items || [];
      const paidAttempt =
        items.find(
          (p) =>
            (!paymentId || p.id === paymentId) &&
            ['captured', 'authorized'].includes(p.status)
        ) || items.find((p) => ['captured', 'authorized'].includes(p.status));

      if (paidAttempt) {
        return {
          verified: true,
          payment: paidAttempt,
          resolvedOrderId: paidAttempt.order_id || orderId,
          resolvedPaymentId: paidAttempt.id || paymentId || '',
        };
      }
    }
  } catch (err) {
    console.warn('Razorpay API verification fallback error:', err?.error?.description || err.message);
  }

  return { verified: false };
};

/**
 * Shared verifier: validates HMAC signature first, then falls back to Razorpay API
 * so same-window retries and recovered payments confirm reliably.
 */
const verifyRazorpayPayment = async ({
  razorpayOrderId = '',
  razorpayPaymentId = '',
  razorpaySignature = '',
}) => {
  const cleanOrderId = razorpayOrderId ? String(razorpayOrderId).trim() : '';
  const cleanPaymentId = razorpayPaymentId ? String(razorpayPaymentId).trim() : '';
  const cleanSignature = razorpaySignature ? String(razorpaySignature).trim() : '';

  if (verifyRazorpaySignature(cleanOrderId, cleanPaymentId, cleanSignature)) {
    return {
      verified: true,
      method: cleanOrderId.startsWith('order_mock_') ? 'mock' : 'signature',
      resolvedOrderId: cleanOrderId,
      resolvedPaymentId: cleanPaymentId,
      resolvedSignature: cleanSignature,
    };
  }

  if (isRazorpayConfigured() && (cleanOrderId || cleanPaymentId)) {
    const apiCheck = await verifyRazorpayPaymentViaApi(cleanOrderId, cleanPaymentId);
    if (apiCheck.verified) {
      return {
        verified: true,
        method: 'razorpay_api',
        resolvedOrderId: apiCheck.resolvedOrderId || cleanOrderId,
        resolvedPaymentId: apiCheck.resolvedPaymentId || cleanPaymentId,
        resolvedSignature: cleanSignature,
      };
    }
  }

  return {
    verified: false,
    resolvedOrderId: cleanOrderId,
    resolvedPaymentId: cleanPaymentId,
    resolvedSignature: cleanSignature,
  };
};

module.exports = {
  razorpayInstance,
  isRazorpayConfigured,
  isLiveRazorpayMode,
  createRazorpayOrder,
  verifyRazorpaySignature,
  verifyRazorpayPaymentViaApi,
  verifyRazorpayPayment,
};
