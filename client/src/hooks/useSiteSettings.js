import { useState, useEffect } from 'react';
import { fetchWithDedup, getCachedQuery } from '../utils/apiCache';

export const DEFAULT_SITE_SETTINGS = {
  platformName: 'Sri Venkateswara India (SR Marketplace)',
  locationName: 'Whitefield, Bengaluru, Karnataka',
  address: 'RS Commercial Complex, Whitefield Main Road, Bengaluru, KA - 560066',
  city: 'Bengaluru',
  state: 'Karnataka',
  pincode: '560066',
  mapLink: '',
  primaryPhone: '+91 98765 43210',
  secondaryPhone: '',
  whatsappNumber: '+91 98765 43210',
  supportEmail: 'support@srivenkateswaraindia.com',
  secondaryEmail: '',
  grievanceEmail: 'support@srivenkateswaraindia.com',
  businessHours: 'Mon - Sat, 9:00 AM - 9:00 PM IST',
  aboutSummary:
    'Your premier multi-vendor marketplace connecting you directly with trusted local stores, verified brand outlets, and artisans across India.',
};

let cachedSiteSettings = null;

const SETTINGS_ENDPOINT = '/contact/site-settings';
const SETTINGS_TTL_MS = 120000;

/**
 * Fetches and subscribes to public site location, address, phone, and email settings
 * with in-flight deduplication so Navbar/Footer/Contact/About share a single request.
 */
export const useSiteSettings = () => {
  const [siteSettings, setSiteSettings] = useState(() => {
    const cached = getCachedQuery(SETTINGS_ENDPOINT);
    if (cached?.data?.settings) {
      return { ...DEFAULT_SITE_SETTINGS, ...cached.data.settings };
    }
    return cachedSiteSettings || DEFAULT_SITE_SETTINGS;
  });

  useEffect(() => {
    let mounted = true;

    const loadSettings = async (force = false) => {
      const existing = getCachedQuery(SETTINGS_ENDPOINT);
      if (!force && existing && Date.now() - existing.updatedAt < SETTINGS_TTL_MS && existing.data?.settings) {
        const merged = { ...DEFAULT_SITE_SETTINGS, ...existing.data.settings };
        cachedSiteSettings = merged;
        if (mounted) setSiteSettings(merged);
        return;
      }

      try {
        const payload = await fetchWithDedup(SETTINGS_ENDPOINT);
        if (mounted && payload?.success && payload.settings) {
          const merged = { ...DEFAULT_SITE_SETTINGS, ...payload.settings };
          cachedSiteSettings = merged;
          setSiteSettings(merged);
        }
      } catch {
        // Keep clean defaults if offline
      }
    };

    loadSettings(false);

    const handleUpdated = (evt) => {
      if (evt?.detail && typeof evt.detail === 'object') {
        const merged = { ...DEFAULT_SITE_SETTINGS, ...evt.detail };
        cachedSiteSettings = merged;
        if (mounted) setSiteSettings(merged);
      } else {
        loadSettings(true);
      }
    };

    window.addEventListener('site-settings-updated', handleUpdated);
    return () => {
      mounted = false;
      window.removeEventListener('site-settings-updated', handleUpdated);
    };
  }, []);

  return siteSettings;
};

export const formatWhatsappDigits = (raw = '') => {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '919876543210';
  return digits.length === 10 ? `91${digits}` : digits;
};
