import { useState, useEffect } from 'react';
import api from '../services/api';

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

/**
 * Fetches and subscribes to public site location, address, phone, and email settings
 * so Footer, Contact, and About pages automatically update when Admin changes Settings.
 */
export const useSiteSettings = () => {
  const [siteSettings, setSiteSettings] = useState(
    () => cachedSiteSettings || DEFAULT_SITE_SETTINGS
  );

  useEffect(() => {
    let mounted = true;

    const loadSettings = async () => {
      try {
        const res = await api.get('/contact/site-settings');
        if (mounted && res.data?.success && res.data.settings) {
          const merged = { ...DEFAULT_SITE_SETTINGS, ...res.data.settings };
          cachedSiteSettings = merged;
          setSiteSettings(merged);
        }
      } catch {
        // Keep clean defaults if offline
      }
    };

    loadSettings();

    const handleUpdated = (evt) => {
      if (evt?.detail && typeof evt.detail === 'object') {
        const merged = { ...DEFAULT_SITE_SETTINGS, ...evt.detail };
        cachedSiteSettings = merged;
        if (mounted) setSiteSettings(merged);
      } else {
        loadSettings();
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
