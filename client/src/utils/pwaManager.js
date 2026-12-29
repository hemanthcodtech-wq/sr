export const PWA_APPS = {
  customer: {
    role: 'customer',
    name: 'SV India Customer',
    shortName: 'SV Customer',
    tagline: 'Customer Shopping, Live Tracking & Verified Stores',
    manifestHref: '/manifest-customer.webmanifest',
    icon192: '/icons/customer-192.png',
    icon512: '/icons/customer-512.png',
    themeColor: '#0f8a48',
    accentBg: 'bg-emerald-600 hover:bg-emerald-700',
    softBg: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    badgeClass: 'bg-emerald-600 text-white',
  },
  vendor: {
    role: 'vendor',
    name: 'SV India Vendor',
    shortName: 'SV Vendor',
    tagline: 'Complete Vendor Store, Orders, 5-Level Referrals & Payouts',
    manifestHref: '/manifest-vendor.webmanifest',
    icon192: '/icons/vendor-192.png',
    icon512: '/icons/vendor-512.png',
    themeColor: '#0c2a5e',
    accentBg: 'bg-[#0c2a5e] hover:bg-[#153e85]',
    softBg: 'bg-blue-50 border-blue-200 text-slate-900',
    badgeClass: 'bg-amber-400 text-slate-950',
  },
  admin: {
    role: 'admin',
    name: 'SV India Admin',
    shortName: 'SV Admin',
    tagline: 'Master Admin Panel for Vendors, Catalog, Orders & Settings',
    manifestHref: '/manifest-admin.webmanifest',
    icon192: '/icons/admin-192.png',
    icon512: '/icons/admin-512.png',
    themeColor: '#312e81',
    accentBg: 'bg-indigo-700 hover:bg-indigo-800',
    softBg: 'bg-indigo-50 border-indigo-200 text-indigo-950',
    badgeClass: 'bg-indigo-700 text-white',
  },
};

let initialized = false;

export const getPwaRoleFromPath = (pathname = '/') => {
  if (pathname.startsWith('/admin')) return 'admin';
  if (pathname.startsWith('/vendor')) return 'vendor';
  return 'customer';
};

export const setActivePwaRole = (role = 'customer') => {
  if (typeof document === 'undefined') return;
  const config = PWA_APPS[role] || PWA_APPS.customer;

  const manifestEl = document.getElementById('app-manifest') || document.querySelector('link[rel="manifest"]');
  if (manifestEl && manifestEl.getAttribute('href') !== config.manifestHref) {
    manifestEl.setAttribute('href', config.manifestHref);
  }

  const faviconEl = document.getElementById('app-favicon') || document.querySelector('link[rel="icon"]');
  if (faviconEl && faviconEl.getAttribute('href') !== config.icon192) {
    faviconEl.setAttribute('href', config.icon192);
  }

  const appleEl = document.getElementById('app-apple-icon') || document.querySelector('link[rel="apple-touch-icon"]');
  if (appleEl && appleEl.getAttribute('href') !== config.icon192) {
    appleEl.setAttribute('href', config.icon192);
  }

  const themeEl = document.getElementById('app-theme-color') || document.querySelector('meta[name="theme-color"]');
  if (themeEl && themeEl.getAttribute('content') !== config.themeColor) {
    themeEl.setAttribute('content', config.themeColor);
  }
};

export const isStandaloneApp = () => {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator?.standalone === true
  );
};

export const initPwaSupport = () => {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((reg) => reg?.update?.().catch(() => {}))
      .catch((err) => {
        console.warn('SW registration note:', err?.message);
      });
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    window.__SR_DEFERRED_INSTALL_PROMPT__ = e;
    window.__SR_DEFERRED_PROMPT_ROLE__ = getPwaRoleFromPath(window.location.pathname || '/');
    window.dispatchEvent(new CustomEvent('sr-pwa-prompt-ready'));
  });

  window.addEventListener('appinstalled', () => {
    window.__SR_DEFERRED_INSTALL_PROMPT__ = null;
    window.__SR_DEFERRED_PROMPT_ROLE__ = null;
    window.dispatchEvent(new CustomEvent('sr-pwa-installed'));
  });
};

export const getDeferredPrompt = (expectedRole = null) => {
  if (typeof window === 'undefined') return null;
  const prompt = window.__SR_DEFERRED_INSTALL_PROMPT__ || null;
  if (!prompt) return null;
  if (
    expectedRole &&
    window.__SR_DEFERRED_PROMPT_ROLE__ &&
    window.__SR_DEFERRED_PROMPT_ROLE__ !== expectedRole
  ) {
    return null;
  }
  return prompt;
};

export const clearDeferredPrompt = () => {
  if (typeof window !== 'undefined') {
    window.__SR_DEFERRED_INSTALL_PROMPT__ = null;
    window.__SR_DEFERRED_PROMPT_ROLE__ = null;
  }
};
