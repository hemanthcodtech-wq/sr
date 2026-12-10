export const toStoreSlug = (name = '') =>
  String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const getStorePath = (storeOrVendor, fallbackName = '') => {
  if (!storeOrVendor) return '/stores';
  if (typeof storeOrVendor === 'string') {
    return `/stores/${encodeURIComponent(storeOrVendor)}`;
  }

  const slug =
    storeOrVendor.slug ||
    toStoreSlug(storeOrVendor.storeName || storeOrVendor.name || fallbackName);
  const id = storeOrVendor._id || storeOrVendor.vendor?._id || storeOrVendor.vendor;
  const segment = slug || id;
  return segment ? `/stores/${encodeURIComponent(segment)}` : '/stores';
};
