import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import confetti from 'canvas-confetti';
import {
  ShieldCheck,
  CreditCard,
  Truck,
  CheckCircle2,
  Lock,
  ArrowRight,
  AlertCircle,
  Package,
  Wallet,
  Banknote,
  Tag,
  MapPin,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  FileText,
  Sparkles,
  Plus,
  Check,
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import api from '../services/api';

const Checkout = () => {
  const { cartItems, cartTotal, clearCart } = useCart();
  const { user, refreshUser } = useAuth();
  const { success, error, info } = useToast();
  const navigate = useNavigate();

  // Selected Saved Address index or 'custom'
  const [selectedAddressIndex, setSelectedAddressIndex] = useState(0);
  const [isAddressDropdownOpen, setIsAddressDropdownOpen] = useState(false);
  const [saveToProfile, setSaveToProfile] = useState(false);
  const [addressTag, setAddressTag] = useState('Home');

  const [shippingAddress, setShippingAddress] = useState({
    fullName: user?.name || '',
    phone: user?.phone || '',
    street: user?.savedAddresses?.[0]?.street || user?.address || '',
    city: user?.savedAddresses?.[0]?.city || '',
    state: user?.savedAddresses?.[0]?.state || '',
    zipCode: user?.savedAddresses?.[0]?.zipCode || '',
    country: 'India',
  });

  // Autofill when user addresses load
  useEffect(() => {
    if (user?.savedAddresses && user.savedAddresses.length > 0) {
      const defaultAddr = user.savedAddresses.find((a) => a.isDefault) || user.savedAddresses[0];
      setShippingAddress({
        fullName: defaultAddr.fullName || user.name || '',
        phone: defaultAddr.phone || user.phone || '',
        street: defaultAddr.street || '',
        city: defaultAddr.city || '',
        state: defaultAddr.state || '',
        zipCode: defaultAddr.zipCode || '',
        country: defaultAddr.country || 'India',
      });
    }
  }, [user]);

  // Payment method: 'Razorpay' | 'Wallet' | 'Cash on Delivery'
  const [paymentMethod, setPaymentMethod] = useState('Razorpay');

  // Coupon state
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [availableCoupons, setAvailableCoupons] = useState([]);

  useEffect(() => {
    const fetchCoupons = async () => {
      try {
        const res = await api.get('/coupons/my-coupons');
        if (res.data?.success && Array.isArray(res.data.coupons)) {
          setAvailableCoupons(res.data.coupons);
        }
      } catch (e) {
        setAvailableCoupons([]);
      }
    };
    fetchCoupons();
  }, []);

  // Extra ₹25 handling fee for Cash on Delivery per user request
  const codFee = paymentMethod === 'Cash on Delivery' ? 25 : 0;

  // Calculate final payable amount after coupon and COD handling fee
  const finalPayable = Math.max(0, cartTotal - couponDiscount + codFee);

  const [loading, setLoading] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState(null);
  const [showSimulatedModal, setShowSimulatedModal] = useState(false);
  const [pendingPaymentData, setPendingPaymentData] = useState(null);

  const PENDING_ORDER_STORAGE_KEY = 'pending_razorpay_order_verify';
  const [pendingConfirmOrder, setPendingConfirmOrder] = useState(() => {
    try {
      const saved = localStorage.getItem(PENDING_ORDER_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const paymentSuccessHandledRef = useRef(false);
  const activeRazorpaySessionRef = useRef(null);
  const autoRecoveredRef = useRef(false);

  const handleApplyCoupon = async (e, directCode = null) => {
    if (e && e.preventDefault) e.preventDefault();
    const code = (directCode || couponCode).trim().toUpperCase();
    if (!code) return;

    try {
      const res = await api.post('/coupons/validate', { code, cartTotal });
      if (res.data?.success && res.data.coupon) {
        const c = res.data.coupon;
        setCouponDiscount(c.discount);
        setAppliedCoupon({ code: c.code, discount: c.discount, desc: c.description });
        setCouponCode(c.code);
        success(`Coupon ${c.code} applied! ₹${c.discount} deducted.`);
      }
    } catch (err) {
      error(err.response?.data?.message || 'Invalid or expired promo code.');
    }
  };

  const handleSelectSavedAddress = (addr, index) => {
    setSelectedAddressIndex(index);
    setShippingAddress({
      fullName: addr.fullName || user?.name || '',
      phone: addr.phone || user?.phone || '',
      street: addr.street || '',
      city: addr.city || '',
      state: addr.state || '',
      zipCode: addr.zipCode || '',
      country: addr.country || 'India',
    });
    // Automatically close the saved address dropdown upon selection
    setIsAddressDropdownOpen(false);
    success(`Selected ${addr.tag || 'Saved'} address`);
  };

  const handleConfirmAddress = async () => {
    if (
      !shippingAddress.fullName?.trim() ||
      !shippingAddress.phone?.trim() ||
      !shippingAddress.street?.trim() ||
      !shippingAddress.city?.trim() ||
      !shippingAddress.state?.trim() ||
      !shippingAddress.zipCode?.trim()
    ) {
      error('Please complete all required shipping address fields');
      return;
    }

    if (saveToProfile) {
      try {
        await api.post('/profile/addresses', {
          tag: addressTag || 'Home',
          fullName: shippingAddress.fullName,
          phone: shippingAddress.phone,
          street: shippingAddress.street,
          city: shippingAddress.city,
          state: shippingAddress.state,
          zipCode: shippingAddress.zipCode,
          country: shippingAddress.country || 'India',
          isDefault: true,
        });
        if (refreshUser) refreshUser();
        success('Address saved to your address book!');
      } catch (_) {}
    }

    // Close dropdown on save/confirmation
    setIsAddressDropdownOpen(false);
  };

  const handleInputChange = (e) => {
    setShippingAddress({ ...shippingAddress, [e.target.name]: e.target.value });
  };

  const handleCheckoutSubmit = async (e) => {
    e.preventDefault();

    if (!shippingAddress.fullName || !shippingAddress.phone || !shippingAddress.street || !shippingAddress.city || !shippingAddress.zipCode) {
      error('Please complete all required shipping address fields');
      return;
    }

    // Check wallet balance if paying with Amezon Wallet
    if (paymentMethod === 'Wallet') {
      if ((user?.walletBalance || 0) < finalPayable) {
        error(`Insufficient wallet balance (₹${user?.walletBalance || 0}). Please select Razorpay or COD.`);
        return;
      }
    }

    setLoading(true);

    const orderItemsPayload = cartItems.map((item) => ({
      ...item,
      product: item.product?._id || item.product,
      promotedByVendor:
        item.promotedByVendor ||
        (typeof window !== 'undefined'
          ? sessionStorage.getItem('amezon_ref_vendor_' + (item.product?._id || item.product))
          : null) ||
        null,
    }));

    // If Wallet or COD: Call dedicated backend route
    if (paymentMethod === 'Wallet' || paymentMethod === 'Cash on Delivery') {
      try {
        const res = await api.post('/orders/cod-or-wallet-checkout', {
          items: orderItemsPayload,
          shippingAddress,
          totalAmount: finalPayable,
          paymentMethod,
          couponCode: appliedCoupon?.code || null,
        });

        if (res.data?.success) {
          clearCart();
          setOrderSuccess(res.data.order);
          success(`Order confirmed via ${paymentMethod}!`);
          if (refreshUser) refreshUser();

          confetti({
            particleCount: 100,
            spread: 70,
            origin: { y: 0.6 },
          });
        }
      } catch (err) {
        error(err.response?.data?.message || 'Could not place order');
      } finally {
        setLoading(false);
      }
      return;
    }

    // Default: Razorpay Payment Flow
    try {
      const res = await api.post('/orders/initiate-checkout', {
        items: orderItemsPayload,
        shippingAddress,
        couponCode: appliedCoupon?.code || null,
      });

      if (!res.data.success) {
        throw new Error(res.data.message || 'Could not initiate checkout');
      }

      const { order, razorpayKeyId, isMock, validatedItems, totalAmount } = res.data;

      if (!isMock && window.Razorpay && razorpayKeyId && !razorpayKeyId.includes('placeholder')) {
        paymentSuccessHandledRef.current = false;
        activeRazorpaySessionRef.current = {
          razorpayOrderId: order.id,
          items: validatedItems,
          shippingAddress,
          totalAmount,
          couponCode: appliedCoupon?.code || null,
          hadFailure: false,
        };

        const options = {
          key: razorpayKeyId,
          amount: order.amount || Math.round(totalAmount * 100),
          currency: 'INR',
          name: 'Sri Venkateswara India',
          description: `Checkout for ${cartItems.length} items`,
          image: '/logo.png',
          order_id: order.id,
          retry: {
            enabled: true,
            max_count: 4,
          },
          prefill: {
            name: shippingAddress.fullName,
            email: user?.email || 'customer@example.com',
            contact: shippingAddress.phone,
          },
          theme: {
            color: '#0c2a5e',
          },
          handler: async (response) => {
            paymentSuccessHandledRef.current = true;
            await finalizeOrder({
              items: validatedItems,
              shippingAddress,
              totalAmount,
              couponCode: appliedCoupon?.code || null,
              razorpayOrderId: response.razorpay_order_id || order.id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });
          },
          modal: {
            ondismiss: () => {
              // Brief delay so a succeeding handler firing alongside modal close settles first
              setTimeout(async () => {
                if (paymentSuccessHandledRef.current) return;

                const session = activeRazorpaySessionRef.current;
                if (session?.razorpayOrderId) {
                  try {
                    const recRes = await api.post('/orders/recover-razorpay-order', {
                      razorpayOrderId: session.razorpayOrderId,
                      items: session.items,
                      shippingAddress: session.shippingAddress,
                      totalAmount: session.totalAmount,
                      couponCode: session.couponCode,
                    });
                    if (recRes.data?.success && recRes.data?.order) {
                      paymentSuccessHandledRef.current = true;
                      try {
                        localStorage.removeItem(PENDING_ORDER_STORAGE_KEY);
                      } catch {}
                      setPendingConfirmOrder(null);
                      clearCart();
                      setOrderSuccess(recRes.data.order);
                      success('Payment confirmed and order saved!');
                      if (refreshUser) refreshUser();
                      confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
                      setLoading(false);
                      return;
                    }
                  } catch (recErr) {
                    console.warn('Razorpay dismiss recovery check:', recErr?.message);
                  }
                }

                setLoading(false);
                info(
                  session?.hadFailure
                    ? 'Payment was not completed. Please try again whenever ready.'
                    : 'Checkout cancelled'
                );
              }, 250);
            },
          },
        };

        const rzp = new window.Razorpay(options);
        rzp.on('payment.failed', (failResp) => {
          // Keep the Razorpay modal open so the user can retry in the same window
          if (activeRazorpaySessionRef.current) {
            activeRazorpaySessionRef.current.hadFailure = true;
          }
          const desc = failResp?.error?.description;
          info(
            desc
              ? `Payment failed (${desc}). Please retry inside the payment window.`
              : 'Payment failed. You can retry directly in the payment window.'
          );
        });
        rzp.open();
      } else {
        // Simulated / Sandbox test checkout mode
        setPendingPaymentData({
          items: validatedItems,
          shippingAddress,
          totalAmount: finalPayable,
          orderId: order.id,
        });
        setShowSimulatedModal(true);
        setLoading(false);
      }
    } catch (err) {
      console.error('Checkout error:', err);
      error(err.response?.data?.message || err.message || 'Checkout failed');
      setLoading(false);
    }
  };

  const finalizeOrder = async (orderPayload) => {
    const payloadToSave = {
      ...orderPayload,
      couponCode: orderPayload.couponCode ?? appliedCoupon?.code ?? null,
    };

    try {
      localStorage.setItem(PENDING_ORDER_STORAGE_KEY, JSON.stringify(payloadToSave));
      setPendingConfirmOrder(payloadToSave);
    } catch {}

    setLoading(true);
    let lastError = null;
    try {
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        try {
          const res = await api.post('/orders/verify-and-create', payloadToSave);
          if (res.data?.success && res.data?.order) {
            try {
              localStorage.removeItem(PENDING_ORDER_STORAGE_KEY);
            } catch {}
            setPendingConfirmOrder(null);
            clearCart();
            setOrderSuccess(res.data.order);
            success(res.data.alreadySaved ? 'Order confirmed!' : 'Order placed successfully! Merchants notified.');
            if (refreshUser) refreshUser();

            confetti({
              particleCount: 100,
              spread: 70,
              origin: { y: 0.6 },
            });
            return;
          }
        } catch (err) {
          lastError = err;
          const status = err?.response?.status;
          const isRetryable = !status || status >= 500;
          if (attempt === 1 && isRetryable) {
            await new Promise((r) => setTimeout(r, 900));
            continue;
          }
          break;
        }
      }

      // Final recovery check via Razorpay Orders API in case signature mismatch happened on a retry
      if (payloadToSave.razorpayOrderId && !String(payloadToSave.razorpayOrderId).startsWith('order_mock_')) {
        try {
          const recRes = await api.post('/orders/recover-razorpay-order', payloadToSave);
          if (recRes.data?.success && recRes.data?.order) {
            try {
              localStorage.removeItem(PENDING_ORDER_STORAGE_KEY);
            } catch {}
            setPendingConfirmOrder(null);
            clearCart();
            setOrderSuccess(recRes.data.order);
            success('Payment verified with Razorpay and order saved!');
            if (refreshUser) refreshUser();
            confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
            return;
          }
        } catch (recErr) {
          lastError = recErr;
        }
      }

      error(
        lastError?.response?.data?.message ||
          'Payment succeeded on Razorpay, but confirming the order timed out. Click "Confirm & Save Order" below.'
      );
    } finally {
      setLoading(false);
      setShowSimulatedModal(false);
    }
  };

  useEffect(() => {
    if (!orderSuccess && user && pendingConfirmOrder?.razorpayPaymentId && !autoRecoveredRef.current) {
      autoRecoveredRef.current = true;
      finalizeOrder(pendingConfirmOrder);
    }
  }, [user, orderSuccess, pendingConfirmOrder]);

  const handleSimulatedSuccess = async () => {
    if (!pendingPaymentData) return;
    await finalizeOrder({
      items: pendingPaymentData.items,
      shippingAddress: pendingPaymentData.shippingAddress,
      totalAmount: pendingPaymentData.totalAmount,
      razorpayOrderId: pendingPaymentData.orderId,
      razorpayPaymentId: `pay_mock_${Date.now()}`,
      razorpaySignature: 'simulated_valid_signature',
    });
  };

  // SUCCESS SCREEN MATCHING REFERENCE (Screenshot 4)
  if (orderSuccess) {
    const isPaid = orderSuccess.paymentStatus === 'Completed' || orderSuccess.paymentStatus === 'paid';
    const isCod = orderSuccess.paymentMethod?.toLowerCase().includes('cash') || orderSuccess.paymentMethod?.toLowerCase().includes('cod');
    const firstItem = orderSuccess.items?.[0];
    const firstItemImg = firstItem?.product?.images?.[0] || firstItem?.image || 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=200&auto=format&fit=crop&q=80';

    return (
      <div className="max-w-xl mx-auto px-4 py-12 text-center space-y-6 select-none animate-in fade-in duration-300">
        <div className="bg-white p-6 sm:p-8 rounded-3xl border border-slate-200 glow-card space-y-6 shadow-xl">
          {/* Green checkmark circle */}
          <div className="w-16 h-16 rounded-full bg-emerald-100 border-4 border-emerald-50 text-emerald-600 flex items-center justify-center mx-auto shadow-md">
            <CheckCircle2 className="w-9 h-9" />
          </div>

          <div className="space-y-1">
            <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center justify-center gap-1.5">
              <span>Order Confirmed!</span>
              <span className="text-xl">🥳</span>
            </h1>
            <p className="text-xs text-slate-500">
              {isCod
                ? 'Your order has been placed. Pay when it arrives at your doorstep.'
                : 'Your payment was successful and the order is confirmed.'}
            </p>
          </div>

          {/* Reference Order Card */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 text-left text-xs space-y-3 shadow-2xs">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="space-y-1.5">
                <div>
                  <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">ORDER ID</div>
                  <div className="font-mono font-black text-slate-800 text-xs sm:text-sm break-all">
                    {orderSuccess._id}
                  </div>
                </div>
                {orderSuccess.invoiceNumber && (
                  <div className="text-[11px] font-mono text-slate-500">
                    Invoice: <span className="font-bold text-slate-700">{orderSuccess.invoiceNumber}</span>
                  </div>
                )}
              </div>
              <div className="text-right shrink-0">
                <div className="text-lg font-black text-slate-900">
                  ₹{orderSuccess.totalAmount?.toLocaleString('en-IN')}
                </div>
              </div>
            </div>

            {(orderSuccess.razorpayOrderId || orderSuccess.razorpayPaymentId) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                {orderSuccess.razorpayOrderId && (
                  <div>
                    <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                      RAZORPAY ORDER ID
                    </div>
                    <div className="font-mono font-bold text-slate-800 text-[11px] break-all mt-0.5">
                      {orderSuccess.razorpayOrderId}
                    </div>
                  </div>
                )}
                {orderSuccess.razorpayPaymentId && (
                  <div>
                    <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                      RAZORPAY PAYMENT ID
                    </div>
                    <div className="font-mono font-bold text-emerald-700 text-[11px] break-all mt-0.5">
                      {orderSuccess.razorpayPaymentId}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2 text-slate-600">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">EXPECTED DELIVERY</span>
                <span className="font-bold text-slate-800 text-xs">
                  {orderSuccess.expectedDelivery || 'Arriving within 3-5 business days'}
                </span>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">PAYMENT STATUS</span>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className={`w-2 h-2 rounded-full ${isPaid ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                  <span className="font-bold text-slate-800">
                    {isPaid ? 'Payment Confirmed' : 'Pay on Delivery'}
                  </span>
                </div>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">PAYMENT METHOD</span>
                <span className="font-bold text-slate-800 text-xs">
                  {orderSuccess.paymentMethod || 'Cash on Delivery'}
                </span>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">DELIVER TO</span>
                <span className="font-medium text-slate-700 text-xs leading-relaxed">
                  {orderSuccess.shippingAddress?.fullName}, {orderSuccess.shippingAddress?.street}, {orderSuccess.shippingAddress?.city}, {orderSuccess.shippingAddress?.state} - {orderSuccess.shippingAddress?.zipCode}
                </span>
              </div>
            </div>

            {/* Items summary */}
            {orderSuccess.items && orderSuccess.items.length > 0 && (
              <div className="pt-3 border-t border-slate-100">
                <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider mb-2">
                  ITEMS ORDERED ({orderSuccess.items.length})
                </span>
                <div className="flex items-center gap-3 p-2 rounded-xl bg-slate-50 border border-slate-100">
                  <img
                    src={firstItemImg}
                    alt={firstItem?.product?.title || 'Product'}
                    className="w-12 h-12 rounded-lg object-cover bg-white border border-slate-200"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-slate-800 text-xs truncate">
                      {firstItem?.product?.title || firstItem?.title || 'Ordered Product'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Qty: {firstItem?.quantity || 1} • ₹{firstItem?.price?.toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Action Buttons Matching Screenshot 4 */}
          <div className="space-y-2.5 pt-1">
            <Link
              to={`/order/${orderSuccess._id}`}
              className="w-full py-3 px-4 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-black text-xs sm:text-sm transition flex items-center justify-center gap-2 shadow-md hover:scale-[1.01] active:scale-95"
            >
              <Truck className="w-4 h-4" />
              <span>Track Order</span>
            </Link>

            <Link
              to="/my-orders"
              className="w-full py-3 px-4 rounded-xl bg-white border border-purple-300 text-purple-700 hover:bg-purple-50 font-black text-xs sm:text-sm transition flex items-center justify-center gap-2"
            >
              <span>View Order</span>
            </Link>

            <Link
              to="/products"
              className="w-full py-2.5 px-4 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 font-bold text-xs sm:text-sm transition flex items-center justify-center"
            >
              <span>Continue Shopping</span>
            </Link>

            {/* Gated Tax Invoice Button (Only if Paid) */}
            {isPaid ? (
              <a
                href={`http://localhost:5000/api/orders/${orderSuccess._id}/invoice-preview`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-purple-600 hover:text-purple-800 pt-2"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Download Official Tax Invoice</span>
              </a>
            ) : (
              <div className="text-[11px] text-slate-400 flex items-center justify-center gap-1 pt-2">
                <Lock className="w-3 h-3" />
                <span>Tax invoice is unlocked after payment upon delivery</span>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // EMPTY CART SCREEN
  if (cartItems.length === 0) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center space-y-4">
        {pendingConfirmOrder?.razorpayPaymentId ? (
          <div className="p-5 rounded-2xl border border-amber-200 bg-amber-50 text-left space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900 space-y-1">
                <p className="font-black text-sm">Pending Razorpay Order Confirmation</p>
                <p>Razorpay Payment ID: <span className="font-mono font-bold">{pendingConfirmOrder.razorpayPaymentId}</span></p>
                {pendingConfirmOrder.razorpayOrderId && (
                  <p>Razorpay Order ID: <span className="font-mono font-bold">{pendingConfirmOrder.razorpayOrderId}</span></p>
                )}
              </div>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => finalizeOrder(pendingConfirmOrder)}
              className="w-full py-2.5 px-4 bg-[#0c2a5e] text-white text-xs font-bold rounded-xl hover:bg-[#133b80] disabled:opacity-60 cursor-pointer"
            >
              {loading ? 'Confirming Order...' : 'Confirm & Save Paid Order'}
            </button>
          </div>
        ) : (
          <>
            <Package className="w-12 h-12 text-slate-400 mx-auto" />
            <h2 className="text-xl font-bold text-slate-800">Your shopping cart is empty</h2>
            <Link to="/products" className="inline-block px-5 py-2.5 bg-[#0c2a5e] text-white text-xs font-bold rounded-xl">
              Start Exploring Products
            </Link>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-10 2xl:px-14 py-8 space-y-8 select-none">
      <div>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">Checkout &amp; Delivery</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-1">Review saved delivery addresses, apply discount coupons, and complete payment</p>
      </div>

      {pendingConfirmOrder?.razorpayPaymentId && (
        <div className="p-4 sm:p-5 rounded-2xl border border-amber-300 bg-amber-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-950 space-y-0.5">
              <p className="font-black text-sm">Payment received — complete order confirmation</p>
              <p>
                Razorpay Order: <span className="font-mono font-bold">{pendingConfirmOrder.razorpayOrderId || '—'}</span> · Payment:{' '}
                <span className="font-mono font-bold">{pendingConfirmOrder.razorpayPaymentId}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => finalizeOrder(pendingConfirmOrder)}
            className="px-4 py-2.5 bg-[#0c2a5e] text-white text-xs font-bold rounded-xl hover:bg-[#133b80] disabled:opacity-60 shrink-0 cursor-pointer"
          >
            {loading ? 'Confirming...' : 'Confirm & Save Order'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Delivery Address & Payment Method Form */}
        <div className="lg:col-span-7 space-y-6">
          <form onSubmit={handleCheckoutSubmit} className="space-y-6">
            {/* 1. SAVED ADDRESS SELECTION */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-6 sm:p-8 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-[#0c2a5e]" />
                  <h2 className="text-base font-black text-slate-900">1. Delivery Address</h2>
                </div>
                <div className="flex items-center gap-3">
                  {shippingAddress.fullName && (
                    <button
                      type="button"
                      onClick={() => setIsAddressDropdownOpen(!isAddressDropdownOpen)}
                      className="text-xs font-bold text-[#0c2a5e] hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <span>{isAddressDropdownOpen ? 'Close Address Selector' : 'Change Address'}</span>
                      {isAddressDropdownOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  )}
                  <Link to="/profile?tab=settings" className="text-xs font-bold text-slate-500 hover:text-slate-800">
                    Manage
                  </Link>
                </div>
              </div>

              {/* Collapsed Selected Address Card */}
              {!isAddressDropdownOpen && shippingAddress.fullName ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-slate-50/90 border border-slate-200/90 rounded-2xl">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-[10px] uppercase px-2 py-0.5 rounded bg-[#0c2a5e] text-white">
                        Delivering To
                      </span>
                      <strong className="text-sm font-bold text-slate-900">{shippingAddress.fullName}</strong>
                      <span className="text-xs text-slate-500 font-medium">({shippingAddress.phone})</span>
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-1">
                      {shippingAddress.street}, {shippingAddress.city}, {shippingAddress.state} - <strong className="text-slate-900">{shippingAddress.zipCode}</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAddressDropdownOpen(true)}
                    className="px-3.5 py-1.5 text-xs font-bold text-[#0c2a5e] bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition shadow-2xs flex items-center justify-center gap-1.5 self-start sm:self-auto cursor-pointer"
                  >
                    <span>Change</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                /* Expanded Address Selector & Form (Closes when address selected or confirmed) */
                <div className="space-y-4 pt-1 animate-fadeIn">
                  {user?.savedAddresses && user.savedAddresses.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-700">Choose from Saved Address Book:</span>
                        <span className="text-[11px] text-slate-400">Click to select &amp; close</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-2">
                        {user.savedAddresses.map((addr, idx) => (
                          <div
                            key={idx}
                            onClick={() => handleSelectSavedAddress(addr, idx)}
                            className={`p-4 rounded-2xl border text-xs cursor-pointer transition flex flex-col justify-between ${
                              selectedAddressIndex === idx
                                ? 'border-[#0c2a5e] bg-blue-50/50 shadow-2xs'
                                : 'border-slate-200 hover:border-slate-300 bg-white'
                            }`}
                          >
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <span className="font-extrabold text-[10px] uppercase px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                                  {addr.tag || 'Home'}
                                </span>
                                {selectedAddressIndex === idx && (
                                  <span className="text-[11px] font-bold text-[#0c2a5e] flex items-center gap-1">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Selected
                                  </span>
                                )}
                              </div>
                              <strong className="text-sm font-bold text-slate-900 block">{addr.fullName}</strong>
                              <p className="text-slate-600 line-clamp-2 mt-0.5">
                                {addr.street}, {addr.city} - {addr.zipCode}
                              </p>
                            </div>
                            <span className="text-slate-500 text-[11px] mt-2 block font-medium">Phone: {addr.phone}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Editable Shipping Address Fields */}
                  <div className="space-y-3 pt-2 border-t border-slate-100">
                    <span className="text-xs font-bold text-slate-700 block">Or Enter / Edit Delivery Details:</span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div className="space-y-1">
                        <label className="font-bold text-slate-700">Recipient Full Name *</label>
                        <input
                          type="text"
                          name="fullName"
                          required
                          value={shippingAddress.fullName}
                          onChange={handleInputChange}
                          className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0c2a5e]"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="font-bold text-slate-700">Contact Phone Number *</label>
                        <input
                          type="tel"
                          name="phone"
                          required
                          value={shippingAddress.phone}
                          onChange={handleInputChange}
                          className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0c2a5e]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1 text-xs">
                      <label className="font-bold text-slate-700">Street Address &amp; House Number *</label>
                      <input
                        type="text"
                        name="street"
                        required
                        value={shippingAddress.street}
                        onChange={handleInputChange}
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0c2a5e]"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-3 text-xs">
                      <div className="space-y-1">
                        <label className="font-bold text-slate-700">City *</label>
                        <input
                          type="text"
                          name="city"
                          required
                          value={shippingAddress.city}
                          onChange={handleInputChange}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0c2a5e]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="font-bold text-slate-700">State *</label>
                        <input
                          type="text"
                          name="state"
                          required
                          value={shippingAddress.state}
                          onChange={handleInputChange}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0c2a5e]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="font-bold text-slate-700">PIN Code *</label>
                        <input
                          type="text"
                          name="zipCode"
                          required
                          value={shippingAddress.zipCode}
                          onChange={handleInputChange}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0c2a5e]"
                        />
                      </div>
                    </div>

                    {/* Save to Profile Option */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                      <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={saveToProfile}
                          onChange={(e) => setSaveToProfile(e.target.checked)}
                          className="w-4 h-4 text-[#0c2a5e] rounded"
                        />
                        <span>Save this address to my profile address book</span>
                      </label>
                      <button
                        type="button"
                        onClick={handleConfirmAddress}
                        className="px-4 py-2 bg-[#0c2a5e] text-white rounded-xl text-xs font-bold hover:bg-[#153e85] transition cursor-pointer self-start sm:self-auto flex items-center gap-1.5 shadow-2xs"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Confirm &amp; Use Address</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 2. PAYMENT METHOD SELECTION */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-6 sm:p-8 space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <CreditCard className="w-5 h-5 text-[#0c2a5e]" />
                <h2 className="text-base font-black text-slate-900">2. Payment Method</h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                {/* Method 1: Online Payment (Cards, UPI, NetBanking, Wallets) */}
                <div
                  onClick={() => setPaymentMethod('Razorpay')}
                  className={`p-5 rounded-2xl border cursor-pointer transition flex flex-col justify-between ${
                    paymentMethod === 'Razorpay'
                      ? 'border-[#0c2a5e] bg-blue-50/70 shadow-xs ring-2 ring-[#0c2a5e]'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="w-10 h-10 rounded-xl bg-[#0c2a5e] text-white flex items-center justify-center shadow-xs">
                      <CreditCard className="w-5 h-5" />
                    </div>
                    <div>
                      <strong className="text-sm font-extrabold text-slate-900 block">Online Payment</strong>
                      <p className="text-[11.5px] text-slate-500 mt-1 leading-relaxed">
                        UPI (GPay, PhonePe, Paytm), Credit / Debit Cards &amp; NetBanking
                      </p>
                    </div>
                  </div>
                  <span className="text-[10.5px] text-emerald-700 font-extrabold mt-3 inline-flex items-center gap-1">
                    ✓ Instant Confirmation &amp; Fast Dispatch
                  </span>
                </div>

                {/* Method 2: Cash on Delivery (+₹25 Handling Fee) */}
                <div
                  onClick={() => setPaymentMethod('Cash on Delivery')}
                  className={`p-5 rounded-2xl border cursor-pointer transition flex flex-col justify-between ${
                    paymentMethod === 'Cash on Delivery'
                      ? 'border-[#0c2a5e] bg-blue-50/70 shadow-xs ring-2 ring-[#0c2a5e]'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center shadow-xs">
                        <Banknote className="w-5 h-5" />
                      </div>
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                        +₹25 COD Fee
                      </span>
                    </div>
                    <div>
                      <strong className="text-sm font-extrabold text-slate-900 block">Cash on Delivery</strong>
                      <p className="text-[11.5px] text-slate-500 mt-1 leading-relaxed">
                        Pay cash or scan UPI QR code upon doorstep delivery. (Includes extra ₹25 COD convenience charge).
                      </p>
                    </div>
                  </div>
                  <span className="text-[10.5px] text-amber-700 font-extrabold mt-3 inline-flex items-center gap-1">
                    ● Pay at Doorstep (₹{finalPayable.toLocaleString('en-IN')})
                  </span>
                </div>
              </div>

              {/* Submit Button */}
              <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Lock className="w-4 h-4 text-emerald-600" />
                  <span>256-Bit Encrypted Secure Checkout</span>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="py-3 px-8 rounded-2xl bg-[#0c2a5e] hover:bg-[#153e85] text-white font-extrabold text-sm shadow-md transition cursor-pointer disabled:bg-slate-300"
                >
                  {loading
                    ? 'Processing Order...'
                    : paymentMethod === 'Cash on Delivery'
                    ? `Place COD Order (₹${finalPayable.toLocaleString('en-IN')})`
                    : `Pay Online (₹${finalPayable.toLocaleString('en-IN')})`}
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* Right Column: Order Summary & Coupon Card */}
        <div className="lg:col-span-5 space-y-5">
          {/* Promo Coupon Application */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-6 space-y-3.5 text-xs">
            <div className="flex items-center justify-between font-bold text-slate-900">
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-amber-600" />
                <span>Have a Promo Coupon?</span>
              </div>
              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200/60">
                Referral Discounts
              </span>
            </div>

            <form onSubmit={handleApplyCoupon} className="flex gap-2">
              <input
                type="text"
                placeholder="e.g. REF200, WELCOME100, DASARA20"
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value)}
                className="flex-1 px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl uppercase font-mono font-bold focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0c2a5e]"
              />
              <button
                type="submit"
                className="px-4 py-2.5 bg-[#0c2a5e] text-white font-bold rounded-xl hover:bg-[#153e85] transition cursor-pointer"
              >
                Apply
              </button>
            </form>

            {/* Available Vouchers Chips */}
            {availableCoupons && availableCoupons.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" /> Available for You:
                </div>
                <div className="flex flex-wrap gap-2">
                  {availableCoupons.map((c, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={(e) => {
                        setCouponCode(c.code);
                        handleApplyCoupon(e, c.code);
                      }}
                      className={`group px-3 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 transition text-left cursor-pointer ${
                        appliedCoupon?.code === c.code
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-amber-50/70 border-amber-300/80 text-amber-900 hover:bg-amber-100 hover:border-amber-400'
                      }`}
                    >
                      <span className="font-mono">{c.code}</span>
                      <span className="opacity-75">
                        {c.discountType === 'percent' ? `(${c.discountAmount}% off)` : `(₹${c.discountAmount} off)`}
                      </span>
                      {appliedCoupon?.code === c.code ? (
                        <CheckCircle2 className="w-3.5 h-3.5 ml-1 text-white" />
                      ) : (
                        <span className="text-[10px] uppercase font-extrabold px-1.5 py-0.2 rounded bg-amber-200/80 text-amber-800 ml-1">
                          Tap to Apply
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {appliedCoupon && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-[11px] font-bold flex justify-between items-center">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Applied: <strong>{appliedCoupon.code}</strong> — {appliedCoupon.desc}</span>
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-emerald-700 font-extrabold">-₹{appliedCoupon.discount.toLocaleString('en-IN')}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAppliedCoupon(null);
                      setCouponDiscount(0);
                      setCouponCode('');
                    }}
                    className="text-slate-400 hover:text-red-500 font-bold ml-1 text-xs"
                    title="Remove coupon"
                  >
                    ✕
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Cart Items Summary */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-6 space-y-4">
            <h3 className="font-extrabold text-base text-slate-900 pb-3 border-b border-slate-100">
              Order Summary ({cartItems.length} {cartItems.length === 1 ? 'item' : 'items'})
            </h3>

            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto pr-1">
              {cartItems.map(({ product, quantity }) => {
                const itemPrice = product.discountPrice && product.discountPrice < product.price ? product.discountPrice : product.price;
                return (
                  <div key={product._id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-3">
                      <img
                        src={
                          (Array.isArray(product.images) && product.images[0]) ||
                          product.image ||
                          product.thumbnail ||
                          'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=80&auto=format&fit=crop&q=80'
                        }
                        alt={product.title}
                        className="w-12 h-12 rounded-xl object-contain bg-slate-50 border border-slate-200"
                        onError={(e) => {
                          e.target.src = 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=80&auto=format&fit=crop&q=80';
                        }}
                      />
                      <div>
                        <h4 className="font-bold text-slate-900 line-clamp-1 max-w-[170px]">{product.title}</h4>
                        <span className="text-slate-500">Qty: {quantity}</span>
                      </div>
                    </div>
                    <strong className="text-slate-900 font-extrabold">
                      ₹{(itemPrice * quantity).toLocaleString('en-IN')}
                    </strong>
                  </div>
                );
              })}
            </div>

            {/* Price Calculations */}
            <div className="pt-3 border-t border-slate-100 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Items Subtotal:</span>
                <span>₹{cartTotal.toLocaleString('en-IN')}</span>
              </div>

              {couponDiscount > 0 && (
                <div className="flex justify-between text-emerald-600 font-bold">
                  <span>Coupon Discount:</span>
                  <span>-₹{couponDiscount.toLocaleString('en-IN')}</span>
                </div>
              )}

              <div className="flex justify-between text-slate-600">
                <span>Standard Delivery:</span>
                <span className="text-emerald-600 font-bold uppercase">FREE</span>
              </div>

              {paymentMethod === 'Cash on Delivery' && (
                <div className="flex justify-between text-amber-700 font-bold">
                  <span>Cash on Delivery Handling:</span>
                  <span>+₹25</span>
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 flex justify-between text-sm font-black text-slate-900">
                <span>Total Payable:</span>
                <span className="text-base text-[#0c2a5e]">₹{finalPayable.toLocaleString('en-IN')}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* MODAL: SIMULATED TEST PAYMENT POPUP (SANDBOX MODE) */}
      {showSimulatedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 sm:p-8 space-y-5 shadow-2xl border border-slate-200 text-center">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 text-[#0c2a5e] flex items-center justify-center mx-auto">
              <CreditCard className="w-7 h-7" />
            </div>

            <div className="space-y-1">
              <h3 className="font-black text-slate-900 text-lg">Razorpay Sandbox Gateway</h3>
              <p className="text-xs text-slate-500">
                Simulating verified payment for ₹{pendingPaymentData?.totalAmount?.toLocaleString('en-IN')}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-left text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Order ID:</span>
                <strong className="font-mono text-slate-800">{pendingPaymentData?.orderId}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Items:</span>
                <strong className="text-slate-800">{pendingPaymentData?.items?.length} products</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Customer:</span>
                <strong className="text-slate-800">{pendingPaymentData?.shippingAddress?.fullName}</strong>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setShowSimulatedModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSimulatedSuccess}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-sm"
              >
                Authorize &amp; Complete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Checkout;
