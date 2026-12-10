import React, { useState, useEffect } from 'react';
import {
  CreditCard,
  Building,
  CheckCircle2,
  Clock,
  ArrowLeft,
  XCircle,
  AlertCircle,
  ExternalLink,
  Search,
  Filter,
  Check,
  X,
  TrendingUp,
  Banknote,
  Send,
  ShieldCheck,
  RefreshCw,
  Copy,
  Sliders,
  DollarSign,
  User,
  Phone,
  Users,
  Wallet,
  Gift,
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import AdminLayout from '../../components/admin/AdminLayout';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';

const AdminSettlements = ({ initialSection = 'settlements' }) => {
  const { success, error } = useToast();
  const [section, setSection] = useState(initialSection); // 'settlements' | 'wallets' | 'transactions' | 'referrals'
  const [settlements, setSettlements] = useState([]);
  const [analyticsData, setAnalyticsData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('all'); // 'all', 'pending', 'completed', 'rejected'
  const [searchQuery, setSearchQuery] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState('all');
  const [refEventFilter, setRefEventFilter] = useState('all'); // 'all' | 'purchase' | 'renewal'

  // Settlement processing modal
  const [activeSettlement, setActiveSettlement] = useState(null);
  const [transRef, setTransRef] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Direct wallet settlement modal (for unsettled referral/sales wallet balances)
  const [walletSettleTarget, setWalletSettleTarget] = useState(null);
  const [walletSettleAmount, setWalletSettleAmount] = useState('');
  const [walletSettleRef, setWalletSettleRef] = useState('');
  const [walletSettleNotes, setWalletSettleNotes] = useState('');

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    fetchAllData();
  }, []);

  const fetchAllData = async () => {
    try {
      setLoading(true);
      const [stlRes, analyticsRes] = await Promise.all([
        api.get('/settlements/admin'),
        api.get('/admin/wallet-referral-analytics').catch(() => ({ data: { success: false } })),
      ]);
      if (stlRes.data?.success) {
        setSettlements(stlRes.data.settlements || []);
      }
      if (analyticsRes.data?.success) {
        setAnalyticsData(analyticsRes.data);
      }
    } catch (err) {
      console.error('Failed to load settlements & analytics:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchSettlements = fetchAllData;

  const handleOpenWalletSettle = (vw) => {
    setWalletSettleTarget(vw);
    setWalletSettleAmount(String(vw.walletBalance || ''));
    setWalletSettleRef(`UTR-WLT-${Math.floor(10000000 + Math.random() * 90000000)}`);
    setWalletSettleNotes('Vendor wallet & referral commission bank settlement');
  };

  const handleWalletSettleSubmit = async (e) => {
    e.preventDefault();
    if (!walletSettleTarget) return;
    const amt = Number(walletSettleAmount);
    if (!amt || amt <= 0 || amt > walletSettleTarget.walletBalance) {
      error(`Enter a valid amount up to ₹${walletSettleTarget.walletBalance}`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/admin/settle-vendor-wallet', {
        vendorId: walletSettleTarget.vendorId,
        amount: amt,
        transactionReference: walletSettleRef.trim(),
        notes: walletSettleNotes.trim(),
      });
      if (res.data?.success) {
        success(res.data.message || `Settled ₹${amt.toLocaleString('en-IN')} successfully!`);
        setWalletSettleTarget(null);
        fetchAllData();
      }
    } catch (err) {
      error(err.response?.data?.message || 'Failed to settle vendor wallet balance');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenProcess = (settlement) => {
    setActiveSettlement(settlement);
    setTransRef(`UTR${Math.floor(1000000000 + Math.random() * 9000000000)}`);
    setAdminNotes(`Bank NEFT/IMPS settlement transferred to ${settlement.bankDetails?.bankName || 'Store Account'}`);
  };

  const handleProcessSubmit = async (status) => {
    if (!activeSettlement) return;

    if (status === 'completed' && !transRef.trim()) {
      error('Please provide a Bank UTR / Transaction Reference number');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.put(`/settlements/${activeSettlement._id}/process`, {
        status,
        transactionReference: transRef.trim(),
        adminNotes: adminNotes.trim(),
      });

      if (res.data?.success) {
        success(
          status === 'completed'
            ? `Payout of ₹${activeSettlement.amount?.toLocaleString('en-IN')} marked as Settled & Disbursed!`
            : `Settlement request rejected and ₹${activeSettlement.amount?.toLocaleString('en-IN')} refunded to vendor wallet.`
        );
        setActiveSettlement(null);
        fetchSettlements();
        window.dispatchEvent(new CustomEvent('settlements-updated'));
      }
    } catch (err) {
      error(err.response?.data?.message || 'Could not process settlement');
    } finally {
      setSubmitting(false);
    }
  };

  // Filter settlements
  const filteredSettlements = settlements.filter((s) => {
    const matchesTab =
      activeTab === 'all' || (s.status || '').toLowerCase() === activeTab.toLowerCase();

    const vendorName = s.store?.storeName || s.vendor?.name || '';
    const email = s.vendor?.email || '';
    const accNumber = s.bankDetails?.accountNumber || '';
    const matchesSearch =
      vendorName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      accNumber.includes(searchQuery);

    return matchesTab && matchesSearch;
  });

  const summary = analyticsData?.summary || {};
  const vendorWallets = analyticsData?.vendorWallets || [];
  const referralAnalytics = analyticsData?.referralAnalytics || {};
  const levelBreakdown = referralAnalytics.levelBreakdown || [
    { level: 1, percentage: 8, txCount: 0, totalAmount: 0, purchaseAmount: 0, renewalAmount: 0 },
    { level: 2, percentage: 6, txCount: 0, totalAmount: 0, purchaseAmount: 0, renewalAmount: 0 },
    { level: 3, percentage: 3, txCount: 0, totalAmount: 0, purchaseAmount: 0, renewalAmount: 0 },
    { level: 4, percentage: 2, txCount: 0, totalAmount: 0, purchaseAmount: 0, renewalAmount: 0 },
    { level: 5, percentage: 1, txCount: 0, totalAmount: 0, purchaseAmount: 0, renewalAmount: 0 },
  ];
  const topReferrers = referralAnalytics.topReferrers || [];
  const allTransactions = analyticsData?.transactions || [];
  const referralTransactions = referralAnalytics.referralTransactions || [];

  const filteredTransactions = allTransactions.filter((t) => {
    const matchesType = txTypeFilter === 'all' || t.type === txTypeFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQ =
      !q ||
      (t.vendor?.name || '').toLowerCase().includes(q) ||
      (t.vendor?.email || '').toLowerCase().includes(q) ||
      (t.description || '').toLowerCase().includes(q) ||
      (t.referenceId || '').toLowerCase().includes(q);
    return matchesType && matchesQ;
  });

  const filteredReferralTransactions = referralTransactions.filter((t) => {
    const isRenewal = t.eventType === 'renewal' || /renewal/i.test(t.description || '');
    const matchesEv =
      refEventFilter === 'all' ||
      (refEventFilter === 'renewal' && isRenewal) ||
      (refEventFilter === 'purchase' && !isRenewal);
    const q = searchQuery.trim().toLowerCase();
    const matchesQ =
      !q ||
      (t.vendor?.name || '').toLowerCase().includes(q) ||
      (t.vendor?.email || '').toLowerCase().includes(q) ||
      (t.description || '').toLowerCase().includes(q) ||
      (t.referredVendor?.name || '').toLowerCase().includes(q);
    return matchesEv && matchesQ;
  });

  const filteredWallets = vendorWallets.filter((w) => {
    const q = searchQuery.trim().toLowerCase();
    return (
      !q ||
      (w.name || '').toLowerCase().includes(q) ||
      (w.storeName || '').toLowerCase().includes(q) ||
      (w.email || '').toLowerCase().includes(q) ||
      (w.referralCode || '').toLowerCase().includes(q)
    );
  });

  // Analytics Metrics
  const totalPayoutRequested = settlements.reduce((sum, s) => sum + (s.amount || 0), 0);
  const pendingCount = settlements.filter((s) => s.status === 'pending' || s.status === 'requested').length;
  const pendingAmount = settlements
    .filter((s) => s.status === 'pending' || s.status === 'requested')
    .reduce((sum, s) => sum + (s.amount || 0), 0);
  const completedAmount = settlements
    .filter((s) => s.status === 'completed')
    .reduce((sum, s) => sum + (s.amount || 0), 0);

  return (
    <AdminLayout
      title="Payouts, Transaction & Referral Analytics"
      subtitle="Settle vendor wallet referral earnings & sales payouts, and audit 5-level referral & ledger analytics"
      onRefresh={fetchSettlements}
    >
      <div className="space-y-6 font-sans select-none pb-12">
        {/* Top Header Hero */}
        <div className="bg-gradient-to-r from-[#0c2a5e] via-indigo-900 to-[#174896] rounded-3xl p-6 sm:p-7 text-white shadow-xl relative overflow-hidden">
          <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="flex items-center gap-4">
              <div className="w-13 h-13 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center text-amber-300 shadow-inner flex-shrink-0">
                <Banknote className="w-7 h-7" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-xl sm:text-2xl font-black tracking-tight">Vendor Payouts &amp; Bank Disbursements</h2>
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                    Live Escrow Settlement
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-blue-200 mt-1 max-w-xl">
                  Disburse accumulated delivered order revenues and vendor referral bonuses directly into merchants' verified bank accounts / UPI.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={fetchSettlements}
                disabled={loading}
                className="p-3 rounded-2xl bg-white/10 hover:bg-white/15 text-white/90 hover:text-white border border-white/15 backdrop-blur-md transition cursor-pointer"
                title="Refresh Settlements"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-300' : ''}`} />
              </button>
            </div>
          </div>
        </div>

        {/* 4 KPI Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">TOTAL REQUESTED</span>
              <div className="text-2xl font-black text-slate-900 font-mono">
                ₹{totalPayoutRequested.toLocaleString('en-IN')}
              </div>
              <span className="text-[11px] text-slate-400 block">{settlements.length} settlement records</span>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-blue-50 text-[#0c2a5e] flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">PENDING APPROVAL</span>
              <div className="text-2xl font-black text-amber-600 font-mono">
                {pendingCount}
              </div>
              <span className="text-[11px] text-amber-700 font-bold block">₹{pendingAmount.toLocaleString('en-IN')} pending</span>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">DISBURSED &amp; SETTLED</span>
              <div className="text-2xl font-black text-emerald-600 font-mono">
                ₹{completedAmount.toLocaleString('en-IN')}
              </div>
              <span className="text-[11px] text-emerald-700 font-bold block">100% transferred</span>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">REFERRAL COMMISSIONS</span>
              <div className="text-2xl font-black text-indigo-700 font-mono">
                ₹{(summary.totalReferralCommissionPaid || 0).toLocaleString('en-IN')}
              </div>
              <span className="text-[11px] text-slate-500 font-medium block">
                {summary.referralTransactionsCount || 0} wallet credits (5 levels)
              </span>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Gift className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* SECTION NAVIGATION TABS */}
        <div className="bg-white p-2 rounded-2xl border border-slate-200 shadow-2xs flex flex-wrap items-center gap-2 text-xs">
          {[
            { id: 'settlements', label: `Payout Requests (${pendingCount} pending)`, icon: Send },
            { id: 'wallets', label: `Vendor Wallets (${vendorWallets.length})`, icon: Wallet },
            { id: 'transactions', label: `Transaction Analysis (${allTransactions.length})`, icon: Activity },
            { id: 'referrals', label: `Referral Analysis (5 Levels)`, icon: Users },
          ].map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-black transition cursor-pointer ${
                  active
                    ? 'bg-[#0c2a5e] text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Filter Controls & Search */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            {/* Search */}
            <div className="relative flex-1 max-w-md">
              <input
                type="text"
                placeholder="Search by vendor, store name, email, referral code, or description..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0c2a5e] transition"
              />
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            </div>

            {section === 'settlements' && (
              <div className="flex items-center gap-1.5 overflow-x-auto text-xs">
                {[
                  { id: 'all', label: 'All Requests' },
                  { id: 'pending', label: `Pending (${pendingCount})` },
                  { id: 'completed', label: 'Completed' },
                  { id: 'rejected', label: 'Rejected' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3.5 py-1.5 rounded-xl font-bold transition cursor-pointer whitespace-nowrap ${
                      activeTab === tab.id
                        ? 'bg-[#0c2a5e] text-white shadow-2xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {section === 'transactions' && (
              <div className="flex items-center gap-1.5 overflow-x-auto text-xs">
                {[
                  { id: 'all', label: 'All Types' },
                  { id: 'referral_bonus', label: 'Referral Bonus' },
                  { id: 'order_earning', label: 'Order Earning' },
                  { id: 'settlement_payout', label: 'Settlement Payout' },
                  { id: 'dropship_commission', label: 'Dropship Commission' },
                  { id: 'admin_adjustment', label: 'Adjustments' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setTxTypeFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer whitespace-nowrap ${
                      txTypeFilter === tab.id
                        ? 'bg-[#0c2a5e] text-white shadow-2xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {section === 'referrals' && (
              <div className="flex items-center gap-1.5 overflow-x-auto text-xs">
                {[
                  { id: 'all', label: 'All Commissions' },
                  { id: 'purchase', label: 'Initial Purchases' },
                  { id: 'renewal', label: 'Plan Renewals' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setRefEventFilter(tab.id)}
                    className={`px-3.5 py-1.5 rounded-xl font-bold transition cursor-pointer whitespace-nowrap ${
                      refEventFilter === tab.id
                        ? 'bg-[#0c2a5e] text-white shadow-2xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* SECTION 1: Settlements Table */}
        {section === 'settlements' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
                <tr>
                  <th className="py-3.5 px-4">Merchant &amp; Store</th>
                  <th className="py-3.5 px-4">Withdrawal Amount</th>
                  <th className="py-3.5 px-4">Bank / UPI Transfer Details</th>
                  <th className="py-3.5 px-4">Requested On</th>
                  <th className="py-3.5 px-4">Payout Status</th>
                  <th className="py-3.5 px-4 text-right">Disburse Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan="6" className="py-12 text-center text-slate-400">
                      <RefreshCw className="w-6 h-6 animate-spin mx-auto text-blue-600 mb-2" />
                      <span>Loading vendor settlement requests...</span>
                    </td>
                  </tr>
                ) : filteredSettlements.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="py-12 text-center text-slate-400">
                      <CreditCard className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                      <p className="font-bold text-slate-700">No settlement requests found</p>
                      <p className="text-xs text-slate-400 mt-0.5">When vendors request wallet withdrawals, they will appear here</p>
                    </td>
                  </tr>
                ) : (
                  filteredSettlements.map((s) => (
                    <tr key={s._id} className="hover:bg-slate-50/80 transition">
                      {/* Merchant */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 font-bold flex items-center justify-center shrink-0">
                            {(s.store?.storeName || s.vendor?.name || 'V').slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900">{s.store?.storeName || s.vendor?.name}</div>
                            <div className="text-[11px] text-slate-400">{s.vendor?.email || s.store?.phone}</div>
                          </div>
                        </div>
                      </td>

                      {/* Payout Amount */}
                      <td className="py-3.5 px-4">
                        <div className="text-sm font-black text-slate-900 font-mono">
                          ₹{s.amount?.toLocaleString('en-IN')}
                        </div>
                        <span className="text-[10px] text-slate-400 font-medium">Ready for payout</span>
                      </td>

                      {/* Bank Details */}
                      <td className="py-3.5 px-4 text-slate-600 space-y-0.5">
                        <div className="font-bold text-slate-800">
                          {s.bankDetails?.bankName || 'Direct Transfer'}
                        </div>
                        <div>
                          A/C: <span className="font-mono font-bold text-slate-900">{s.bankDetails?.accountNumber || 'N/A'}</span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-slate-500">
                          <span>IFSC: <strong className="font-mono uppercase">{s.bankDetails?.ifscCode || 'N/A'}</strong></span>
                          {s.bankDetails?.upiId && (
                            <span className="bg-purple-50 text-purple-700 px-1.5 py-0.2 rounded font-mono">
                              UPI: {s.bankDetails?.upiId}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Date */}
                      <td className="py-3.5 px-4 text-slate-500">
                        <div className="font-medium">
                          {new Date(s.createdAt).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {new Date(s.createdAt).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                            s.status === 'completed'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : s.status === 'rejected'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {s.status === 'completed' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : s.status === 'rejected' ? (
                            <XCircle className="w-3.5 h-3.5" />
                          ) : (
                            <Clock className="w-3.5 h-3.5" />
                          )}
                          <span className="uppercase">{s.status}</span>
                        </span>
                        {s.transactionReference && (
                          <div className="text-[10px] text-slate-400 font-mono mt-1">
                            Ref: {s.transactionReference}
                          </div>
                        )}
                      </td>

                      {/* Action */}
                      <td className="py-3.5 px-4 text-right">
                        {s.status !== 'completed' && s.status !== 'rejected' ? (
                          <button
                            onClick={() => handleOpenProcess(s)}
                            className="px-3.5 py-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold text-xs rounded-xl shadow-xs transition cursor-pointer inline-flex items-center gap-1.5"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Pay &amp; Settle</span>
                          </button>
                        ) : (
                          <span className="text-slate-400 font-bold text-xs">
                            {s.status === 'completed' ? '✓ Settled' : '✕ Rejected'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        )}

        {/* SECTION 2: Direct Vendor Wallets Table */}
        {section === 'wallets' && (
          <div className="space-y-4">
            <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="text-blue-950">
                <strong className="font-black">Unsettled Wallet Liability Across Vendors:</strong>{' '}
                <span className="font-mono font-black text-base ml-1">
                  ₹{(summary.totalWalletLiability || 0).toLocaleString('en-IN')}
                </span>
              </div>
              <span className="text-blue-700 font-semibold">
                All referral bonuses (Levels 1-5) and order earnings are stored here until settled by Admin.
              </span>
            </div>

            <div className="bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
                    <tr>
                      <th className="py-3.5 px-4">Merchant &amp; Code</th>
                      <th className="py-3.5 px-4">Bank / UPI</th>
                      <th className="py-3.5 px-4 text-right">Referral Earned</th>
                      <th className="py-3.5 px-4 text-right">Order Earned</th>
                      <th className="py-3.5 px-4 text-right">Settled So Far</th>
                      <th className="py-3.5 px-4 text-right">Wallet Balance</th>
                      <th className="py-3.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredWallets.length === 0 ? (
                      <tr>
                        <td colSpan="7" className="py-12 text-center text-slate-400">
                          No vendor wallets with balance or referral activity found.
                        </td>
                      </tr>
                    ) : (
                      filteredWallets.map((vw) => (
                        <tr key={vw.vendorId} className="hover:bg-slate-50/80 transition">
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-slate-900">{vw.storeName}</div>
                            <div className="text-[11px] text-slate-500">{vw.name} • {vw.email}</div>
                            {vw.referralCode && (
                              <span className="inline-block mt-0.5 text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-100">
                                {vw.referralCode} ({vw.directReferralsCount} direct)
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-[11px] text-slate-600">
                            <div>{vw.bankDetails?.bankName || 'N/A'}</div>
                            <div className="font-mono font-bold text-slate-800">{vw.bankDetails?.accountNumber || 'Not added'}</div>
                            {vw.bankDetails?.upiId && <div className="font-mono text-purple-700">UPI: {vw.bankDetails.upiId}</div>}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-indigo-700">
                            ₹{(vw.referralEarned || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-emerald-700">
                            ₹{(vw.orderEarned || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-semibold text-slate-600">
                            ₹{(vw.settledTotal || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-black text-slate-900 text-sm">
                            ₹{(vw.walletBalance || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            {vw.walletBalance > 0 ? (
                              <button
                                type="button"
                                onClick={() => handleOpenWalletSettle(vw)}
                                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer shadow-xs"
                              >
                                Settle Wallet
                              </button>
                            ) : (
                              <span className="text-slate-400 font-semibold">₹0 Due</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* SECTION 3: Transaction Analysis */}
        {section === 'transactions' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase">TOTAL CREDITS</span>
                <div className="text-xl font-black text-emerald-700 font-mono mt-1">
                  ₹{(summary.totalCredits || 0).toLocaleString('en-IN')}
                </div>
              </div>
              <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase">TOTAL SETTLED OUT</span>
                <div className="text-xl font-black text-slate-900 font-mono mt-1">
                  ₹{(summary.totalDebits || 0).toLocaleString('en-IN')}
                </div>
              </div>
              <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase">ORDER EARNINGS</span>
                <div className="text-xl font-black text-blue-700 font-mono mt-1">
                  ₹{(summary.totalOrderEarningsCredited || 0).toLocaleString('en-IN')}
                </div>
              </div>
              <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase">UNSETTLED LIABILITY</span>
                <div className="text-xl font-black text-amber-700 font-mono mt-1">
                  ₹{(summary.totalWalletLiability || 0).toLocaleString('en-IN')}
                </div>
              </div>
            </div>

            <div className="bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
                    <tr>
                      <th className="py-3.5 px-4">Date &amp; Time</th>
                      <th className="py-3.5 px-4">Vendor</th>
                      <th className="py-3.5 px-4">Type</th>
                      <th className="py-3.5 px-4">Description</th>
                      <th className="py-3.5 px-4 text-right">Amount</th>
                      <th className="py-3.5 px-4 text-right">Balance After</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTransactions.length === 0 ? (
                      <tr>
                        <td colSpan="6" className="py-12 text-center text-slate-400">
                          No wallet transactions match the selected filters.
                        </td>
                      </tr>
                    ) : (
                      filteredTransactions.slice(0, 200).map((tx) => {
                        const isCredit = Number(tx.amount || 0) >= 0;
                        return (
                          <tr key={tx._id} className="hover:bg-slate-50/80 transition">
                            <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                              {new Date(tx.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-bold text-slate-900">{tx.vendor?.name || 'Vendor'}</div>
                              <div className="text-[11px] text-slate-400">{tx.vendor?.email || ''}</div>
                            </td>
                            <td className="py-3 px-4">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-700 border border-slate-200">
                                {(tx.type || '').replace('_', ' ')}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-slate-700 max-w-md">{tx.description}</td>
                            <td className={`py-3 px-4 text-right font-mono font-black ${isCredit ? 'text-emerald-700' : 'text-rose-600'}`}>
                              {isCredit ? '+' : ''}₹{Number(tx.amount || 0).toLocaleString('en-IN')}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-slate-700">
                              ₹{Number(tx.balanceAfter || 0).toLocaleString('en-IN')}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* SECTION 4: 5-Level Referral Analysis */}
        {section === 'referrals' && (
          <div className="space-y-5">
            {/* Level 1-5 Commission Breakdown */}
            <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200 shadow-2xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                    5-Level Referral Commission Breakdown (8% / 6% / 3% / 2% / 1%)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Initial Purchases: <strong className="text-slate-800">₹{(summary.initialPurchaseReferralTotal || 0).toLocaleString('en-IN')}</strong> ·
                    Renewals: <strong className="text-emerald-700">₹{(summary.renewalReferralTotal || 0).toLocaleString('en-IN')}</strong>
                  </p>
                </div>
                <span className="text-xs font-mono font-black px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                  Total Paid to Wallets: ₹{(summary.totalReferralCommissionPaid || 0).toLocaleString('en-IN')}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                {levelBreakdown.map((lvl) => (
                  <div key={lvl.level} className="p-4 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-slate-900">Level {lvl.level}</span>
                      <span className="text-xs font-black px-2 py-0.5 rounded-full bg-[#0c2a5e] text-white">
                        {lvl.percentage}%
                      </span>
                    </div>
                    <div className="text-xl font-black font-mono text-emerald-700">
                      ₹{(lvl.totalAmount || 0).toLocaleString('en-IN')}
                    </div>
                    <div className="text-[11px] text-slate-500 font-medium">
                      {lvl.txCount || 0} credits ({lvl.purchaseCount || 0} new · {lvl.renewalCount || 0} renew)
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Top Referrers Leaderboard */}
            <div className="bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-900">
                  Top Referrers &amp; Unsettled Referral Wallets ({topReferrers.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Referrer</th>
                      <th className="py-3 px-4">Code</th>
                      <th className="py-3 px-4 text-right">Direct Invites</th>
                      <th className="py-3 px-4 text-right">Purchase / Renewal Credits</th>
                      <th className="py-3 px-4 text-right">Total Referral Earned</th>
                      <th className="py-3 px-4 text-right">Wallet Due</th>
                      <th className="py-3 px-4 text-right">Settle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {topReferrers.length === 0 ? (
                      <tr>
                        <td colSpan="7" className="py-8 text-center text-slate-400">
                          No referral commissions credited yet.
                        </td>
                      </tr>
                    ) : (
                      topReferrers.map((r) => (
                        <tr key={r.vendorId} className="hover:bg-slate-50/80 transition">
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900">{r.storeName}</div>
                            <div className="text-[11px] text-slate-400">{r.name} • {r.email}</div>
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-blue-700">{r.referralCode}</td>
                          <td className="py-3 px-4 text-right font-mono font-bold">{r.directReferralsCount}</td>
                          <td className="py-3 px-4 text-right font-mono text-slate-600">
                            {r.purchaseCommissionCount} / {r.renewalCommissionCount}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-black text-indigo-700">
                            ₹{(r.referralEarned || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-black text-slate-900">
                            ₹{(r.walletBalance || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {r.walletBalance > 0 ? (
                              <button
                                type="button"
                                onClick={() => handleOpenWalletSettle(r)}
                                className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer"
                              >
                                Settle
                              </button>
                            ) : (
                              <span className="text-slate-400">Settled</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Referral Commission Ledger */}
            <div className="bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-900">
                  Referral Commission Ledger ({filteredReferralTransactions.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Recipient Vendor</th>
                      <th className="py-3 px-4">Level &amp; Event</th>
                      <th className="py-3 px-4">Details</th>
                      <th className="py-3 px-4 text-right">Commission</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredReferralTransactions.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="py-8 text-center text-slate-400">
                          No referral commission transactions match the current filter.
                        </td>
                      </tr>
                    ) : (
                      filteredReferralTransactions.slice(0, 200).map((tx) => {
                        const isRenewal = tx.eventType === 'renewal' || /renewal/i.test(tx.description || '');
                        return (
                          <tr key={tx._id} className="hover:bg-slate-50/80 transition">
                            <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                              {new Date(tx.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-bold text-slate-900">{tx.vendor?.name || 'Vendor'}</div>
                              <div className="text-[11px] text-slate-400">{tx.vendor?.email || ''}</div>
                            </td>
                            <td className="py-3 px-4 space-x-1.5">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-50 text-blue-700 border border-blue-200">
                                Level {tx.referralLevel || 1} ({tx.referralRate || 8}%)
                              </span>
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${isRenewal ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`}>
                                {isRenewal ? 'Renewal' : 'Purchase'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-slate-700 max-w-md">{tx.description}</td>
                            <td className="py-3 px-4 text-right font-mono font-black text-emerald-700">
                              +₹{Number(tx.amount || 0).toLocaleString('en-IN')}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Direct Wallet Settlement Modal */}
        {walletSettleTarget && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
            <form
              onSubmit={handleWalletSettleSubmit}
              className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4 text-xs"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-black text-slate-900">Settle Vendor Wallet</h3>
                  <p className="text-xs text-slate-500">{walletSettleTarget.storeName} ({walletSettleTarget.email})</p>
                </div>
                <button
                  type="button"
                  onClick={() => setWalletSettleTarget(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                <span className="font-bold text-emerald-800">Available Wallet Balance</span>
                <span className="text-lg font-black font-mono text-emerald-900">
                  ₹{Number(walletSettleTarget.walletBalance || 0).toLocaleString('en-IN')}
                </span>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-700 block">Amount to Settle (₹) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  max={walletSettleTarget.walletBalance}
                  required
                  value={walletSettleAmount}
                  onChange={(e) => setWalletSettleAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-slate-900"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-700 block">Bank UTR / Transaction Reference *</label>
                <input
                  type="text"
                  required
                  value={walletSettleRef}
                  onChange={(e) => setWalletSettleRef(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-slate-900"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-700 block">Admin Notes</label>
                <input
                  type="text"
                  value={walletSettleNotes}
                  onChange={(e) => setWalletSettleNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
                />
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setWalletSettleTarget(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Settling...' : 'Confirm & Settle Amount'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Process Settlement Modal */}
        {activeSettlement && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
            <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-lg w-full p-6 sm:p-7 space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                    <Banknote className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900">Execute Settlement Payout</h3>
                    <p className="text-xs text-slate-500 font-medium">Disburse funds to vendor bank account</p>
                  </div>
                </div>
                <button
                  onClick={() => setActiveSettlement(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Vendor & Amount Box */}
              <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider block">DISBURSEMENT AMOUNT</span>
                  <div className="text-2xl font-black text-emerald-900 font-mono">
                    ₹{activeSettlement.amount?.toLocaleString('en-IN')}
                  </div>
                  <span className="text-xs text-emerald-700 font-medium">
                    Store: {activeSettlement.store?.storeName || activeSettlement.vendor?.name}
                  </span>
                </div>
                <div className="w-12 h-12 rounded-2xl bg-white text-emerald-700 flex items-center justify-center shadow-2xs font-bold text-lg">
                  ₹
                </div>
              </div>

              {/* Bank Details Card */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                <span className="font-bold text-slate-700 block uppercase tracking-wider text-[10px]">
                  Beneficiary Bank Account
                </span>
                <div className="grid grid-cols-2 gap-2 text-slate-800">
                  <div>
                    <span className="text-slate-400 block text-[11px]">Account Holder:</span>
                    <strong className="font-semibold">{activeSettlement.bankDetails?.accountHolder || 'N/A'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Bank Name:</span>
                    <strong className="font-semibold">{activeSettlement.bankDetails?.bankName || 'Direct'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Account Number:</span>
                    <strong className="font-mono font-bold text-slate-900">{activeSettlement.bankDetails?.accountNumber || 'N/A'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">IFSC Code:</span>
                    <strong className="font-mono uppercase font-bold text-slate-900">{activeSettlement.bankDetails?.ifscCode || 'N/A'}</strong>
                  </div>
                  {activeSettlement.bankDetails?.upiId && (
                    <div className="col-span-2 pt-1 border-t border-slate-200">
                      <span className="text-slate-400 text-[11px]">UPI ID: </span>
                      <strong className="font-mono text-purple-700">{activeSettlement.bankDetails.upiId}</strong>
                    </div>
                  )}
                </div>
              </div>

              {/* Transaction Reference & Notes */}
              <div className="space-y-3 text-xs">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">Bank Transfer Reference / UTR Number *</label>
                  <input
                    type="text"
                    required
                    value={transRef}
                    onChange={(e) => setTransRef(e.target.value)}
                    placeholder="e.g. UTR-98218372"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0c2a5e]"
                  />
                  <span className="text-[10px] text-slate-400">
                    The bank transaction UTR reference is sent in vendor notifications and displayed on their ledger.
                  </span>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">Admin Notes (Optional)</label>
                  <input
                    type="text"
                    value={adminNotes}
                    onChange={(e) => setAdminNotes(e.target.value)}
                    placeholder="e.g. Transferred via NEFT"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0c2a5e]"
                  />
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2.5 pt-3 border-t border-slate-100 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveSettlement(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleProcessSubmit('rejected')}
                  disabled={submitting}
                  className="px-4 py-2.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 font-bold transition cursor-pointer"
                >
                  Reject &amp; Refund
                </button>
                <button
                  type="button"
                  onClick={() => handleProcessSubmit('completed')}
                  disabled={submitting}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold transition shadow-md cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>{submitting ? 'Disbursing...' : 'Mark Disbursed & Settled'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
};

export default AdminSettlements;
