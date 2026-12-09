import React, { useState, useEffect } from 'react';
import {
  Wallet,
  Gift,
  Copy,
  Check,
  TrendingUp,
  CreditCard,
  Building,
  Users,
  ArrowLeft,
  ArrowDownLeft,
  ArrowUpRight,
  ShieldCheck,
  Clock,
  Sparkles,
  Share2,
  AlertCircle,
  HelpCircle,
  Landmark,
  ArrowRight,
  CheckCircle2,
  DollarSign
} from 'lucide-react';
import { Link } from 'react-router-dom';
import VendorLayout from '../../components/vendor/VendorLayout';
import { PageLoader } from '../../components/LoadingScreen';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';

const VendorWallet = () => {
  const { user, refreshUser } = useAuth();
  const { success, error, info } = useToast();

  const [walletData, setWalletData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Settlement Request Modal State
  const [payoutModalOpen, setPayoutModalOpen] = useState(false);
  const [payoutAmount, setPayoutAmount] = useState('');
  const [submittingPayout, setSubmittingPayout] = useState(false);

  useEffect(() => {
    fetchWallet();
  }, []);

  const fetchWallet = async () => {
    try {
      const res = await api.get('/vendors/wallet');
      if (res.data?.success) {
        setWalletData(res.data);
      }
    } catch (err) {
      console.error('Error fetching wallet:', err);
    } finally {
      setLoading(false);
    }
  };

  const referralCode = walletData?.referralCode || user?.referralCode || 'VEND-BZUWC5';
  const referralLink = `${window.location.origin}/register?role=vendor&ref=${referralCode}`;

  const copyCode = () => {
    navigator.clipboard.writeText(referralCode);
    setCopiedCode(true);
    info('Referral Code copied to clipboard!');
    setTimeout(() => setCopiedCode(false), 2500);
  };

  const copyLink = () => {
    navigator.clipboard.writeText(referralLink);
    setCopiedLink(true);
    info('Vendor invitation link copied to clipboard!');
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handlePayoutSubmit = async (e) => {
    e.preventDefault();
    const amount = Number(payoutAmount);

    if (!amount || amount < 50) {
      error('Minimum settlement payout request is ₹50');
      return;
    }

    if (amount > (walletData?.walletBalance || 0)) {
      error('Cannot request more than your current wallet balance');
      return;
    }

    setSubmittingPayout(true);
    try {
      const res = await api.post('/vendors/request-payout', { amount });
      if (res.data?.success) {
        success('Settlement payout request submitted! Admin will transfer funds to your store bank account.');
        setPayoutModalOpen(false);
        setPayoutAmount('');
        fetchWallet();
        refreshUser();
      }
    } catch (err) {
      error(err.response?.data?.message || 'Failed to submit settlement request');
    } finally {
      setSubmittingPayout(false);
    }
  };

  if (loading) {
    return (
      <VendorLayout
        title="Vendor Wallet &amp; Referral Hub"
        subtitle="Track referral bonuses, delivered order revenues, and submit bank settlement requests."
      >
        <PageLoader text="Loading ledger & wallet balance..." />
      </VendorLayout>
    );
  }

  const walletBalance = walletData?.walletBalance || 0;
  const transactions = walletData?.transactions || [];
  const referrals = walletData?.referrals || [];
  const totalReferralEarnings = walletData?.totalReferralEarnings ?? 0;
  const commissionRates = walletData?.commissionRates || [
    { level: 1, percentage: 8 },
    { level: 2, percentage: 6 },
    { level: 3, percentage: 3 },
    { level: 4, percentage: 2 },
    { level: 5, percentage: 1 },
  ];
  const levelsSummary = walletData?.levelsSummary || commissionRates.map((r) => ({ ...r, referralCount: 0, totalEarned: 0 }));
  const levelBarColors = [
    'bg-blue-600',
    'bg-emerald-600',
    'bg-amber-500',
    'bg-purple-600',
    'bg-pink-600',
  ];

  return (
    <VendorLayout
      title="Vendor Wallet &amp; Referral Hub"
      subtitle="Track referral bonuses, delivered order revenues, and submit bank settlement requests."
      actions={
        <div className="flex items-center gap-2">
          <Link
            to="/vendor/profile"
            className="px-3.5 py-2 rounded-2xl bg-white/90 hover:bg-slate-50 border border-slate-200/90 text-slate-700 font-bold text-xs transition-all shadow-2xs hover:shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <Landmark className="w-3.5 h-3.5 text-blue-600" />
            <span>Bank &amp; KYC Settings</span>
          </Link>
          <button
            onClick={() => setPayoutModalOpen(true)}
            disabled={walletBalance < 50}
            className="px-4 py-2 rounded-2xl bg-gradient-to-r from-slate-900 to-slate-800 hover:from-black hover:to-slate-900 text-white font-bold text-xs transition-all shadow-sm hover:shadow flex items-center gap-1.5 cursor-pointer disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed"
          >
            <CreditCard className="w-3.5 h-3.5 text-amber-300" />
            <span>Request Payout</span>
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Main Wallet & Referral Hero Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Wallet Balance Card */}
          <div className="lg:col-span-5 bg-white/85 backdrop-blur-xl p-6 sm:p-7 rounded-3xl border border-white/90 shadow-[0_8px_30px_rgb(0,0,0,0.03)] flex flex-col justify-between space-y-6">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-xl border border-emerald-200/80">
                Ready For Bank Transfer
              </span>
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center">
                <Wallet className="w-5 h-5" />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] text-slate-500 font-bold uppercase tracking-wider">
                Total Available Balance
              </div>
              <div className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight font-sans">
                ₹{walletBalance.toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}
              </div>
              <p className="text-xs text-slate-500 font-medium pt-0.5">
                Accumulated from delivered order sales + vendor referral bonuses.
              </p>
            </div>

            <button
              onClick={() => setPayoutModalOpen(true)}
              disabled={walletBalance < 50}
              className="w-full py-2.5 px-4 rounded-2xl bg-gradient-to-r from-[#0c2a5e] to-[#174896] hover:from-[#091f45] hover:to-[#123978] text-white font-bold text-xs shadow-sm hover:shadow transition-all cursor-pointer disabled:bg-slate-100 disabled:from-slate-100 disabled:to-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              <CreditCard className="w-4 h-4 text-amber-300" />
              <span>Request Payout from Admin</span>
            </button>
          </div>

          {/* Vendor Referral Program Card */}
          <div className="lg:col-span-7 bg-gradient-to-br from-blue-50/70 via-white/85 to-indigo-50/50 backdrop-blur-xl p-6 sm:p-7 rounded-3xl border border-blue-100 shadow-[0_8px_30px_rgb(0,0,0,0.03)] flex flex-col justify-between space-y-5">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-blue-100/80 text-blue-700 text-xs font-bold border border-blue-200/60">
                <Gift className="w-3.5 h-3.5" />
                <span>5-Level Partner Referral Commission Plan</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 leading-snug tracking-tight">
                Earn <span className="text-blue-600">8% to 1%</span> across 5 levels on every purchase &amp; renewal!
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed max-w-xl font-medium">
                Refer unlimited merchants (N referrals). Earn <strong>8%</strong> on Level 1, <strong>6%</strong> on Level 2, <strong>3%</strong> on Level 3, <strong>2%</strong> on Level 4, and <strong>1%</strong> on Level 5 — both on initial plan purchase and every renewal.
              </p>
            </div>

            {/* 5-Level Commission Breakdown Bars */}
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 pt-1">
              {levelsSummary.map((lvl, idx) => {
                const barWidth = Math.min(100, Math.round((lvl.percentage / 8) * 100));
                return (
                  <div
                    key={lvl.level}
                    className="p-2.5 rounded-2xl bg-white/95 border border-slate-200/80 shadow-2xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[11px] font-black text-slate-800">
                      <span>Level {lvl.level}</span>
                      <span className="text-blue-700">{lvl.percentage}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${levelBarColors[idx % levelBarColors.length]}`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-500 font-semibold">
                      <span>{lvl.referralCount} stores</span>
                      <span className="text-emerald-700 font-bold">₹{(lvl.totalEarned || 0).toLocaleString('en-IN')}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Referral Code & Copy Controls */}
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="flex-1 flex items-center justify-between px-4 py-2 bg-white/95 border border-slate-200/80 rounded-2xl shadow-2xs">
                  <span className="text-xs font-medium text-slate-400">Your Code:</span>
                  <span className="font-mono font-bold text-sm text-blue-700 tracking-wide">{referralCode}</span>
                </div>
                <button
                  onClick={copyCode}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-2xl transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs hover:shadow"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode ? 'Copied!' : 'Copy Code'}</span>
                </button>
              </div>

              <div>
                <button
                  onClick={copyLink}
                  className="w-full py-2 px-3 bg-white/90 hover:bg-slate-50 border border-slate-200/80 rounded-2xl text-xs font-bold text-slate-700 transition-all flex items-center justify-center gap-2 cursor-pointer shadow-2xs"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Share2 className="w-3.5 h-3.5 text-blue-600" />}
                  <span>{copiedLink ? 'Shareable Link Copied to Clipboard!' : 'Copy Shareable Referral Registration Link'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Referred Vendors List & Transaction Ledger */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Referred Stores */}
          <div className="lg:col-span-5 bg-white/85 backdrop-blur-xl p-5 sm:p-6 rounded-3xl border border-white/90 shadow-[0_8px_30px_rgb(0,0,0,0.03)] space-y-4">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-600" />
                <h3 className="font-bold text-xs uppercase tracking-wider text-slate-900">
                  5-Level Referral Network ({referrals.length})
                </h3>
              </div>
              <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200/60">
                Total: ₹{totalReferralEarnings.toLocaleString('en-IN')}
              </span>
            </div>

            {referrals.length > 0 ? (
              <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {referrals.map((ref) => (
                  <div key={ref._id} className="py-3 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                        <span className="truncate">{ref.store?.storeName || ref.name}</span>
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                          Level {ref.level || 1} ({ref.percentage || 8}%)
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Joined: {new Date(ref.createdAt).toLocaleDateString('en-IN')}
                      </div>
                    </div>
                    <span className="font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 shrink-0">
                      +₹{(ref.earnedFromVendor || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-8 text-center text-xs text-slate-500 space-y-2">
                <Gift className="w-8 h-8 text-slate-300 mx-auto" />
                <p>No referrals yet. Share your referral link to earn 8%–1% across 5 levels on every purchase &amp; renewal!</p>
              </div>
            )}
          </div>

          {/* Right: Wallet Transaction Ledger */}
          <div className="lg:col-span-7 bg-white/85 backdrop-blur-xl p-5 sm:p-6 rounded-3xl border border-white/90 shadow-[0_8px_30px_rgb(0,0,0,0.03)] space-y-4">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <h3 className="font-bold text-xs uppercase tracking-wider text-slate-900">
                Wallet Transaction History
              </h3>
              <span className="text-xs text-slate-400 font-semibold">{transactions.length} Records</span>
            </div>

            {transactions.length > 0 ? (
              <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto pr-1">
                {transactions.map((tx) => {
                  const isCredit = tx.amount > 0;
                  return (
                    <div key={tx._id} className="py-3 flex items-center justify-between gap-4 text-xs">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 border ${
                            isCredit
                              ? 'bg-emerald-50 text-emerald-600 border-emerald-100'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {isCredit ? <ArrowDownLeft className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                        </div>
                        <div className="space-y-0.5">
                          <div className="font-bold text-slate-900">{tx.description}</div>
                          <div className="text-[11px] text-slate-400 font-medium">
                            {new Date(tx.createdAt).toLocaleDateString('en-IN', {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}{' '}
                            • Status: <span className="capitalize font-bold text-slate-600">{tx.status}</span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className={`font-bold text-sm ${isCredit ? 'text-emerald-600' : 'text-slate-900'}`}>
                          {isCredit ? '+' : ''}₹{Math.abs(tx.amount).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                        </div>
                        <div className="text-[10px] text-slate-400 font-semibold">
                          Bal: ₹{tx.balanceAfter?.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-8 text-center text-xs text-slate-500">
                No transactions recorded yet in your vendor wallet.
              </div>
            )}
          </div>
        </div>

        {/* Payout Modal - Light Morphism */}
        {payoutModalOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white/95 backdrop-blur-2xl max-w-md w-full p-6 sm:p-7 rounded-3xl border border-white/80 shadow-2xl space-y-5 animate-in fade-in zoom-in duration-200">
              <div className="border-b border-slate-100 pb-3 flex items-start justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Request Payout from Admin</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Available Wallet Balance: ₹{walletBalance.toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}
                  </p>
                </div>
                <button
                  onClick={() => setPayoutModalOpen(false)}
                  className="p-1 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handlePayoutSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">Withdrawal Amount (₹) (Min ₹50) *</label>
                  <input
                    type="number"
                    min={50}
                    max={walletBalance}
                    required
                    placeholder="e.g. 50"
                    value={payoutAmount}
                    onChange={(e) => setPayoutAmount(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-2xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 font-bold text-slate-900"
                  />
                </div>

                <div className="p-4 bg-blue-50/70 border border-blue-200/80 rounded-2xl text-xs space-y-1 text-slate-700">
                  <span className="font-bold text-[#0c2a5e] flex items-center gap-1.5">
                    <Building className="w-3.5 h-3.5" />
                    <span>Admin Disbursed Bank Settlement</span>
                  </span>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Once submitted, a settlement request is sent to the Administrator. The Admin will verify and transfer the funds to your registered store bank account / UPI, and your wallet balance will be deducted upon settlement.
                  </p>
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setPayoutModalOpen(false)}
                    className="flex-1 py-2.5 rounded-2xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingPayout}
                    className="flex-1 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md transition cursor-pointer disabled:bg-slate-200 disabled:text-slate-400"
                  >
                    {submittingPayout ? 'Submitting...' : 'Submit Request'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </VendorLayout>
  );
};

export default VendorWallet;
