import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const PRIMARY_SITE_URL = 'https://srivenkateswaraindia.com';
const WWW_SITE_URL = 'https://www.srivenkateswaraindia.com';
const SITE_NAME = 'Sri Venkateswara India';

export const getSiteUrl = () => {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (host === 'www.srivenkateswaraindia.com') return WWW_SITE_URL;
    if (host === 'srivenkateswaraindia.com') return PRIMARY_SITE_URL;
  }
  return PRIMARY_SITE_URL;
};

const ROUTE_META = {
  '/': {
    title: 'Sri Venkateswara India (SR) | Multi-Vendor Online Shopping Marketplace',
    description:
      'Shop online at Sri Venkateswara India (srivenkateswaraindia.com) — verified merchant stores, hot deals, trending products, electronics, home & kitchen, and pan-India delivery.',
  },
  '/products': {
    title: `Explore All Products | ${SITE_NAME}`,
    description:
      'Browse thousands of verified products across electronics, home & kitchen, fashion, beauty, and daily essentials on Sri Venkateswara India.',
  },
  '/stores': {
    title: `Verified Merchant Stores | ${SITE_NAME}`,
    description:
      'Discover trusted local stores, verified brand outlets, and direct merchant storefronts on Sri Venkateswara India.',
  },
  '/vendor/register': {
    title: `Become a Seller — Merchant Plan ₹999 | ${SITE_NAME}`,
    description:
      'Purchase the ₹999 Merchant Plan, launch your verified storefront, list unlimited products, and sell across India on Sri Venkateswara India.',
  },
  '/about': {
    title: `About Us | ${SITE_NAME}`,
    description:
      'Learn about Sri Venkateswara India — our multi-vendor marketplace mission, merchant empowerment, and customer-first shopping experience.',
  },
  '/contact': {
    title: `Contact Support | ${SITE_NAME}`,
    description:
      'Get in touch with Sri Venkateswara India customer care and merchant support team.',
  },
  '/terms': {
    title: `Terms & Conditions | ${SITE_NAME}`,
    description: `Read the terms and conditions for using ${SITE_NAME}.`,
  },
  '/privacy-policy': {
    title: `Privacy Policy | ${SITE_NAME}`,
    description: `Read how ${SITE_NAME} protects and handles your personal data.`,
  },
  '/return-refund': {
    title: `Return & Refund Policy | ${SITE_NAME}`,
    description: `Review the return, replacement, and refund policy on ${SITE_NAME}.`,
  },
  '/shipping-policy': {
    title: `Shipping Policy | ${SITE_NAME}`,
    description: `View shipping timelines, delivery coverage, and order tracking details on ${SITE_NAME}.`,
  },
};

const NOINDEX_PREFIXES = [
  '/admin',
  '/vendor/dashboard',
  '/vendor/products',
  '/vendor/orders',
  '/vendor/wallet',
  '/vendor/promote',
  '/vendor/profile',
  '/checkout',
  '/cart',
  '/wishlist',
  '/profile',
  '/my-orders',
  '/track-order',
  '/order/',
  '/login',
  '/register',
  '/verify-otp',
];

export function setMetaTag(attrName, attrValue, content) {
  let tag = document.head.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attrName, attrValue);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

export function setCanonicalLink(url) {
  let link = document.head.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', url);
}

const RouteSeo = () => {
  const { pathname, search } = useLocation();

  useEffect(() => {
    const siteUrl = getSiteUrl();
    const defaultImage = `${siteUrl}/logo.png`;
    const cleanPath = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
    const isNoIndex = NOINDEX_PREFIXES.some((prefix) => cleanPath.startsWith(prefix));
    const meta = ROUTE_META[cleanPath] || {
      title: `${SITE_NAME} | Multi-Vendor Marketplace`,
      description:
        'Shop verified products, hot deals, and trusted merchant stores on Sri Venkateswara India.',
    };

    // Preserve category context in title for /products?category=...
    let pageTitle = meta.title;
    let canonicalUrl = `${siteUrl}${cleanPath === '/' ? '/' : cleanPath}`;
    if (cleanPath === '/products') {
      const params = new URLSearchParams(search);
      const cat = params.get('category');
      if (cat && cat !== 'All') {
        pageTitle = `${cat} Products | ${SITE_NAME}`;
        canonicalUrl = `${siteUrl}/products?category=${encodeURIComponent(cat)}`;
      }
    }

    document.title = pageTitle;
    setCanonicalLink(canonicalUrl);
    setMetaTag('name', 'description', meta.description);
    setMetaTag(
      'name',
      'robots',
      isNoIndex
        ? 'noindex, nofollow'
        : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
    );
    setMetaTag('property', 'og:title', pageTitle);
    setMetaTag('property', 'og:description', meta.description);
    setMetaTag('property', 'og:url', canonicalUrl);
    setMetaTag('property', 'og:image', defaultImage);
    setMetaTag('name', 'twitter:title', pageTitle);
    setMetaTag('name', 'twitter:description', meta.description);
    setMetaTag('name', 'twitter:image', defaultImage);
  }, [pathname, search]);

  return null;
};

export default RouteSeo;
