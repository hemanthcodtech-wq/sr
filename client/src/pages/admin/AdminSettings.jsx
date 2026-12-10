import React, { useState, useEffect } from 'react';
import {
  MapPin,
  Phone,
  Mail,
  Lock,
  Save,
  Building2,
  Clock,
  Eye,
  EyeOff,
  CheckCircle2,
  Globe,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react';
import AdminLayout from '../../components/admin/AdminLayout';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { DEFAULT_SITE_SETTINGS } from '../../hooks/useSiteSettings';

const AdminSettings = () => {
  const { success, error } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [siteForm, setSiteForm] = useState(DEFAULT_SITE_SETTINGS);

  // Admin password change state
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [savingPassword, setSavingPassword] = useState(false);
  const [showPasswords, setShowPasswords] = useState({
    current: false,
    next: false,
    confirm: false,
  });

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    try {
      setLoading(true);
      const res = await api.get('/admin/settings');
      if (res.data?.success && res.data.settings) {
        setSiteForm({
          ...DEFAULT_SITE_SETTINGS,
          ...res.data.settings,
        });
      }
    } catch (err) {
      console.error('Error fetching settings:', err);
      error('Could not load platform settings');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSiteSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        platformName: siteForm.platformName,
        locationName: siteForm.locationName,
        address: siteForm.address,
        city: siteForm.city,
        state: siteForm.state,
        pincode: siteForm.pincode,
        mapLink: siteForm.mapLink,
        primaryPhone: siteForm.primaryPhone,
        secondaryPhone: siteForm.secondaryPhone,
        whatsappNumber: siteForm.whatsappNumber,
        supportEmail: siteForm.supportEmail,
        secondaryEmail: siteForm.secondaryEmail,
        grievanceEmail: siteForm.grievanceEmail,
        businessHours: siteForm.businessHours,
        aboutSummary: siteForm.aboutSummary,
      };

      const res = await api.put('/admin/settings', payload);
      if (res.data?.success) {
        const updated = { ...DEFAULT_SITE_SETTINGS, ...(res.data.settings || payload) };
        setSiteForm(updated);
        window.dispatchEvent(new CustomEvent('site-settings-updated', { detail: updated }));
        success('Location, address, contact numbers & emails saved and synced to Footer, Contact & About pages!');
      }
    } catch (err) {
      error(err.response?.data?.message || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (!passwordForm.currentPassword || !passwordForm.newPassword) {
      error('Please enter your current and new password');
      return;
    }
    if (passwordForm.newPassword.length < 6) {
      error('New password must be at least 6 characters');
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      error('New password and confirmation do not match');
      return;
    }

    setSavingPassword(true);
    try {
      const res = await api.put('/auth/change-password', {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      if (res.data?.success) {
        success('Admin password updated successfully!');
        setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      }
    } catch (err) {
      error(err.response?.data?.message || 'Failed to update password');
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <AdminLayout
      title="Business Profile & Security Settings"
      subtitle="Update official location, address, support numbers, contact emails, and admin password. Changes auto-sync to Footer, Contact & About pages."
    >
      <div className="space-y-6 select-none font-sans max-w-5xl pb-10">
        {/* Live Sync Info Banner */}
        <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-emerald-50 via-teal-50/70 to-white border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-2 flex-wrap">
                <span>Live Public Website Sync</span>
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                  Auto-Updated
                </span>
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Any changes saved below automatically update your <strong>Footer</strong>, <strong>Contact Us</strong>, and <strong>About Us</strong> pages in real time.
              </p>
            </div>
          </div>
        </div>

        {/* Form 1: Location, Address, Phone & Emails */}
        <form onSubmit={handleSaveSiteSettings} className="space-y-6">
          {/* Card 1: Location & Registered Address */}
          <div className="bg-white rounded-3xl p-5 sm:p-7 border border-slate-200 shadow-2xs space-y-5">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#0c2a5e] flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900">1. Business Location &amp; Office Address</h3>
                <p className="text-xs text-slate-500">Displayed in Website Footer, Contact Page, and About Store Details</p>
              </div>
            </div>

            {loading ? (
              <div className="h-44 bg-slate-100 rounded-2xl animate-pulse" />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-slate-400" />
                    <span>Platform / Business Name *</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={siteForm.platformName}
                    onChange={(e) => setSiteForm({ ...siteForm, platformName: e.target.value })}
                    placeholder="Sri Venkateswara India (SR Marketplace)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    <span>Short Location Name *</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={siteForm.locationName}
                    onChange={(e) => setSiteForm({ ...siteForm, locationName: e.target.value })}
                    placeholder="e.g. Whitefield, Bengaluru, Karnataka"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label className="font-bold text-slate-700">Full Registered Street Address *</label>
                  <textarea
                    rows={2}
                    required
                    value={siteForm.address}
                    onChange={(e) => setSiteForm({ ...siteForm, address: e.target.value })}
                    placeholder="RS Commercial Complex, Whitefield Main Road, Bengaluru, KA - 560066"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:col-span-2">
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">City</label>
                    <input
                      type="text"
                      value={siteForm.city}
                      onChange={(e) => setSiteForm({ ...siteForm, city: e.target.value })}
                      placeholder="Bengaluru"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">State</label>
                    <input
                      type="text"
                      value={siteForm.state}
                      onChange={(e) => setSiteForm({ ...siteForm, state: e.target.value })}
                      placeholder="Karnataka"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">Pin Code</label>
                    <input
                      type="text"
                      value={siteForm.pincode}
                      onChange={(e) => setSiteForm({ ...siteForm, pincode: e.target.value })}
                      placeholder="560066"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>Operating / Support Hours</span>
                  </label>
                  <input
                    type="text"
                    value={siteForm.businessHours}
                    onChange={(e) => setSiteForm({ ...siteForm, businessHours: e.target.value })}
                    placeholder="Mon - Sat, 9:00 AM - 9:00 PM IST"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700">Google Maps Location URL (Optional)</label>
                  <input
                    type="url"
                    value={siteForm.mapLink}
                    onChange={(e) => setSiteForm({ ...siteForm, mapLink: e.target.value })}
                    placeholder="https://maps.google.com/?q=..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label className="font-bold text-slate-700">About &amp; Footer Marketplace Summary</label>
                  <textarea
                    rows={2}
                    value={siteForm.aboutSummary}
                    onChange={(e) => setSiteForm({ ...siteForm, aboutSummary: e.target.value })}
                    placeholder="Short description displayed in Footer and About Us page"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 resize-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Card 2: Support Phone Numbers & Contact Emails */}
          <div className="bg-white rounded-3xl p-5 sm:p-7 border border-slate-200 shadow-2xs space-y-5">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <Phone className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900">2. Official Phone Numbers &amp; Support Emails</h3>
                <p className="text-xs text-slate-500">Customer care phone, WhatsApp helpline, and official email addresses</p>
              </div>
            </div>

            {loading ? (
              <div className="h-36 bg-slate-100 rounded-2xl animate-pulse" />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-blue-600" />
                    <span>Primary Support Phone *</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={siteForm.primaryPhone}
                    onChange={(e) => setSiteForm({ ...siteForm, primaryPhone: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700 flex items-center gap-1.5">
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                    <span>WhatsApp Support Number *</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={siteForm.whatsappNumber}
                    onChange={(e) => setSiteForm({ ...siteForm, whatsappNumber: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700">Alternate Phone (Optional)</label>
                  <input
                    type="text"
                    value={siteForm.secondaryPhone}
                    onChange={(e) => setSiteForm({ ...siteForm, secondaryPhone: e.target.value })}
                    placeholder="+91 ..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-purple-600" />
                    <span>Primary Support Email *</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={siteForm.supportEmail}
                    onChange={(e) => setSiteForm({ ...siteForm, supportEmail: e.target.value })}
                    placeholder="support@srivenkateswaraindia.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700">Grievance / Escalation Email *</label>
                  <input
                    type="email"
                    required
                    value={siteForm.grievanceEmail}
                    onChange={(e) => setSiteForm({ ...siteForm, grievanceEmail: e.target.value })}
                    placeholder="grievance@srivenkateswaraindia.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700">Secondary / Partner Email (Optional)</label>
                  <input
                    type="email"
                    value={siteForm.secondaryEmail}
                    onChange={(e) => setSiteForm({ ...siteForm, secondaryEmail: e.target.value })}
                    placeholder="partners@srivenkateswaraindia.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Updates Footer, Contact Page &amp; About Us immediately after saving</span>
              </div>
              <button
                type="submit"
                disabled={saving || loading}
                className="w-full sm:w-auto py-3 px-7 rounded-2xl bg-[#0c2a5e] hover:bg-[#153e85] text-white font-black text-xs shadow-md transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Saving & Syncing...' : 'Save Location & Contact Settings'}</span>
              </button>
            </div>
          </div>
        </form>

        {/* Form 2: Admin Account Password Change */}
        <form
          onSubmit={handlePasswordChange}
          className="bg-white rounded-3xl p-5 sm:p-7 border border-slate-200 shadow-2xs space-y-5"
        >
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">3. Admin Account Security &amp; Password</h3>
              <p className="text-xs text-slate-500">Change your administrator login password securely</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="space-y-1">
              <label className="font-bold text-slate-700">Current Password *</label>
              <div className="relative">
                <input
                  type={showPasswords.current ? 'text' : 'password'}
                  required
                  value={passwordForm.currentPassword}
                  onChange={(e) =>
                    setPasswordForm({ ...passwordForm, currentPassword: e.target.value })
                  }
                  placeholder="Enter current password"
                  className="w-full pl-3.5 pr-9 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                />
                <button
                  type="button"
                  onClick={() =>
                    setShowPasswords((p) => ({ ...p, current: !p.current }))
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="Toggle current password"
                >
                  {showPasswords.current ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-bold text-slate-700">New Password (Min 6 chars) *</label>
              <div className="relative">
                <input
                  type={showPasswords.next ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={passwordForm.newPassword}
                  onChange={(e) =>
                    setPasswordForm({ ...passwordForm, newPassword: e.target.value })
                  }
                  placeholder="Enter new password"
                  className="w-full pl-3.5 pr-9 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((p) => ({ ...p, next: !p.next }))}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="Toggle new password"
                >
                  {showPasswords.next ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-bold text-slate-700">Confirm New Password *</label>
              <div className="relative">
                <input
                  type={showPasswords.confirm ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={passwordForm.confirmPassword}
                  onChange={(e) =>
                    setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })
                  }
                  placeholder="Re-enter new password"
                  className="w-full pl-3.5 pr-9 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                />
                <button
                  type="button"
                  onClick={() =>
                    setShowPasswords((p) => ({ ...p, confirm: !p.confirm }))
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="Toggle confirm password"
                >
                  {showPasswords.confirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Uses encrypted password hashing for admin portal access</span>
            </div>
            <button
              type="submit"
              disabled={savingPassword}
              className="w-full sm:w-auto py-3 px-7 rounded-2xl bg-slate-900 hover:bg-black text-white font-black text-xs shadow-md transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Lock className="w-4 h-4 text-amber-400" />
              <span>{savingPassword ? 'Updating Password...' : 'Update Admin Password'}</span>
            </button>
          </div>
        </form>
      </div>
    </AdminLayout>
  );
};

export default AdminSettings;
