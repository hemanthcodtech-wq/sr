import React, { useState, useEffect, useMemo } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  Store,
  ShieldCheck,
  Star,
  Package,
  Phone,
  Mail,
  CheckCircle2,
  ShoppingCart,
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
  Heart,
  Crown,
  Truck,
  RotateCcw,
  Sparkles,
  Share2,
  Search,
  LayoutGrid,
  ChevronLeft,
  ChevronRight,
  Quote,
} from 'lucide-react';
import api from '../services/api';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import HeroCarousel from '../components/HeroCarousel';
import { getS3ViewUrl } from '../utils/s3File';
import { getStorePath, toStoreSlug } from '../utils/storeSlug';

const categoryBgColors = [
  'bg-[#e8f0fe] border-blue-200/60',
  'bg-[#fff3e0] border-amber-200/60',
  'bg-[#e0f7fa] border-cyan-200/60',
  'bg-[#fce4ec] border-pink-200/60',
  'bg-[#ede7f6] border-indigo-200/60',
  'bg-[#fce8e6] border-rose-200/60',
  'bg-[#e3f2fd] border-sky-200/60',
  'bg-[#e8f5e9] border-emerald-200/60',
];

const StoreDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToCart, toggleWishlist, isInWishlist } = useCart();
  const { success } = useToast();

  const [store, setStore] = useState(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isExpired, setIsExpired] = useState(false);

  const [activeCategory, setActiveCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [reviewIndex, setReviewIndex] = useState(0);

  const handleShare = () => {
    try {
      if (navigator.share) {
        navigator.share({
          title: store?.storeName || 'Official Store',
          url: window.location.href,
        });
        return;
      }
      if (navigator.clipboard) {
        navigator.clipboard.writeText(window.location.href);
        success('Store link copied to clipboard!');
      }
    } catch {
      // ignore cancelled share dialog
    }
  };

  useEffect(() => {
    let isMounted = true;
    const fetchStore = async () => {
      try {
        setLoading(true);
        const res = await api.get(`/vendors/public-stores/${id}`);
        if (!isMounted) return;

        if (res.data?.success) {
          const storeData = res.data.store;
          setStore(storeData);

          const vendorId = storeData?.vendor?._id || storeData?.vendor;
          const storeId = storeData?._id;

          // Rewrite route cleanly to store name slug (while supporting legacy ObjectId links)
          const canonicalSlug = storeData?.slug || toStoreSlug(storeData?.storeName);
          if (canonicalSlug && decodeURIComponent(id || '') !== canonicalSlug) {
            navigate(getStorePath(storeData), { replace: true });
          }

          // Show strictly only this vendor's products
          const rawProducts = res.data.products || [];
          const vendorOnlyProducts = rawProducts.filter((p) => {
            const pVendorId = (p.vendor?._id || p.vendor || '').toString();
            const pStoreId = (p.store?._id || p.store || '').toString();
            if (vendorId && pVendorId === vendorId.toString()) return true;
            if (storeId && pStoreId === storeId.toString()) return true;
            return false;
          });

          setProducts(vendorOnlyProducts);
          setActiveCategory('All');
          setSearchQuery('');
        }
      } catch (err) {
        if (!isMounted) return;
        if (err.response?.status === 403 && err.response?.data?.isExpired) {
          setIsExpired(true);
        }
        console.error('Error fetching store details:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchStore();

    return () => {
      isMounted = false;
    };
  }, [id, navigate]);

  // Normalized product cards (matching Home.jsx)
  const normalizedProducts = useMemo(() => {
    return products.map((p) => {
      const basePrice = Number(p.price || 0);
      const rawDiscount = Number(p.discountPrice || 0);
      const hasDiscount = rawDiscount > 0 && rawDiscount < basePrice;
      const sellingPrice = hasDiscount ? rawDiscount : basePrice;
      const discountPercent = hasDiscount
        ? Math.round(((basePrice - rawDiscount) / basePrice) * 100)
        : 0;

      return {
        ...p,
        basePrice,
        sellingPrice,
        hasDiscount,
        discountPercent,
        ratingNum: Number(p.rating || 0),
        reviewsNum: Number(p.numReviews || p.reviews?.length || 0),
        stockNum: Number(p.stock ?? 0),
        imageUrl: getS3ViewUrl(p.images?.[0]) || '/logo.png',
      };
    });
  }, [products]);

  // Store categories derived dynamically from store products
  const categoryStats = useMemo(() => {
    const map = {};
    normalizedProducts.forEach((p) => {
      if (!p.category) return;
      if (!map[p.category]) {
        map[p.category] = { name: p.category, img: p.imageUrl, count: 0 };
      }
      map[p.category].count += 1;
    });
    return Object.values(map);
  }, [normalizedProducts]);

  const circleCategories = useMemo(() => {
    return categoryStats.slice(0, 7).map((cat, idx) => ({
      id: `store_cat_${idx}`,
      name: cat.name,
      bgColor: categoryBgColors[idx % categoryBgColors.length],
      img: cat.img || '/logo.png',
      count: cat.count,
    }));
  }, [categoryStats]);

  // Deal spotlight items for stores with discounted products
  const dealProducts = useMemo(() => {
    return normalizedProducts.filter((p) => p.hasDiscount).slice(0, 6);
  }, [normalizedProducts]);

  // Customer reviews extracted from this store's products
  const storeReviews = useMemo(() => {
    const collected = [];
    products.forEach((p) => {
      if (Array.isArray(p.reviews)) {
        p.reviews.forEach((r, idx) => {
          if (r && (r.comment || r.rating)) {
            collected.push({
              id: r._id || `${p._id}-rev-${idx}`,
              name: r.name || 'Verified Customer',
              itemPurchased: p.title,
              productId: p._id,
              rating: Number(r.rating) || 5,
              date: r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-IN') : '',
              comment: r.comment || '',
            });
          }
        });
      }
    });
    return collected;
  }, [products]);

  useEffect(() => {
    if (storeReviews.length <= 1) return;
    const timer = setInterval(() => {
      setReviewIndex((prev) => (prev + 1) % storeReviews.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [storeReviews.length]);

  // Filtered & sorted catalog products
  const filteredProducts = useMemo(() => {
    let list = [...normalizedProducts];
    if (activeCategory !== 'All') {
      list = list.filter(
        (p) => p.category && p.category.toLowerCase() === activeCategory.toLowerCase()
      );
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter(
        (p) =>
          (p.title || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q)
      );
    }
    if (sortBy === 'price-asc') {
      list.sort((a, b) => a.sellingPrice - b.sellingPrice);
    } else if (sortBy === 'price-desc') {
      list.sort((a, b) => b.sellingPrice - a.sellingPrice);
    } else if (sortBy === 'rating') {
      list.sort((a, b) => b.ratingNum - a.ratingNum);
    } else {
      list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    }
    return list;
  }, [normalizedProducts, activeCategory, searchQuery, sortBy]);

  const scrollToCatalog = () => {
    const el = document.getElementById('store-products');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const renderProductCard = (product) => {
    const inWishlist = isInWishlist(product._id);
    return (
      <div
        key={product._id}
        className="bg-white rounded-xl sm:rounded-2xl shadow-xs hover:shadow-lg transition-all duration-200 overflow-hidden flex flex-col justify-between group relative"
      >
        <div className="w-full aspect-[4/3] overflow-hidden bg-slate-100 relative">
          <Link to={`/products/${product._id}`} className="w-full h-full block">
            <img
              src={product.imageUrl}
              alt={product.title}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              loading="lazy"
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = '/logo.png';
              }}
            />
          </Link>

          {product.discountPercent > 0 && (
            <span className="absolute top-1.5 left-1.5 bg-[#e11d48] text-white text-[7.5px] sm:text-[9px] font-black px-1.5 py-0.5 rounded shadow-xs leading-none">
              {product.discountPercent}% OFF
            </span>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleWishlist(product);
            }}
            className={`absolute top-1.5 right-1.5 w-6 h-6 sm:w-7 sm:h-7 rounded-full border flex items-center justify-center transition cursor-pointer ${
              inWishlist
                ? 'bg-rose-50 border-rose-300 text-rose-600 shadow-2xs'
                : 'bg-white/90 hover:bg-rose-50 text-slate-400 hover:text-rose-500 border-slate-200 shadow-xs'
            }`}
            aria-label="Wishlist"
            title={inWishlist ? 'In your Wishlist' : 'Add to Wishlist'}
          >
            <Heart className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${inWishlist ? 'fill-rose-600 text-rose-600' : ''}`} />
          </button>
        </div>

        <div className="p-2 sm:p-2.5 flex-1 flex flex-col justify-between gap-1">
          <div className="space-y-0.5 flex-1 flex flex-col justify-between">
            {product.category && (
              <span className="text-[8px] sm:text-[9px] font-bold uppercase tracking-wide text-slate-400 truncate">
                {product.category}
              </span>
            )}

            <Link
              to={`/products/${product._id}`}
              className="text-[11px] sm:text-xs md:text-sm font-semibold text-slate-800 hover:text-[#0f8a48] line-clamp-2 transition block leading-snug h-[30px] sm:h-[34px] overflow-hidden"
              title={product.title}
            >
              {product.title}
            </Link>

            <div className="flex items-center justify-between gap-0.5 pt-0.5">
              <div className="flex items-baseline gap-1">
                <span className="text-xs sm:text-base font-extrabold text-slate-900 leading-none">
                  ₹{product.sellingPrice.toLocaleString('en-IN')}
                </span>
                {product.hasDiscount && (
                  <span className="text-[9px] sm:text-xs text-slate-400 line-through font-medium hidden sm:inline">
                    ₹{product.basePrice.toLocaleString('en-IN')}
                  </span>
                )}
              </div>
              {product.ratingNum > 0 && (
                <span className="inline-flex items-center gap-0.5 bg-[#0f8a48] text-white text-[8px] sm:text-[10px] font-bold px-1 sm:px-1.5 py-0.5 rounded flex-shrink-0 leading-none">
                  <span>★</span>
                  <span>{product.ratingNum}</span>
                  {product.reviewsNum > 0 && (
                    <span className="hidden sm:inline opacity-90">({product.reviewsNum})</span>
                  )}
                </span>
              )}
            </div>

            <div className="flex items-center justify-between text-[8px] sm:text-[10px] pt-0.5 leading-none gap-1">
              <span
                className={`font-bold px-1 sm:px-1.5 py-0.5 rounded ${
                  product.stockNum > 0
                    ? 'text-emerald-700 bg-emerald-50'
                    : 'text-rose-700 bg-rose-50'
                }`}
              >
                {product.stockNum > 0 ? `In Stock (${product.stockNum})` : 'Out of Stock'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => addToCart(product, 1)}
            disabled={product.stockNum === 0}
            className={`w-full h-8 sm:h-9 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition shadow-2xs ${
              product.stockNum === 0
                ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                : 'bg-[#0f8a48] hover:bg-[#0c723b] active:scale-95 text-white cursor-pointer'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5 flex-shrink-0" />
            <span>{product.stockNum === 0 ? 'Out of Stock' : 'Add to Cart'}</span>
          </button>
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="w-full max-w-[1440px] mx-auto px-2 sm:px-6 lg:px-8 py-4 space-y-4">
        <div className="h-44 sm:h-52 bg-slate-200 rounded-2xl sm:rounded-3xl animate-pulse" />
        <div className="h-40 sm:h-64 bg-slate-100 rounded-xl sm:rounded-3xl animate-pulse" />
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-48 bg-slate-100 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (isExpired) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4 select-none">
        <div className="w-16 h-16 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-black text-slate-900">Store Subscription Renewal Required</h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          This merchant storefront is temporarily offline while the seller completes their platform subscription renewal.
        </p>
        <Link
          to="/stores"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0c2a5e] text-white text-xs font-bold shadow-md hover:bg-blue-800 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Browse Active Official Stores</span>
        </Link>
      </div>
    );
  }

  if (!store) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4 select-none">
        <Store className="w-12 h-12 text-slate-400 mx-auto" />
        <h2 className="text-2xl font-black text-slate-900">Store Not Found</h2>
        <p className="text-xs text-slate-600">The store you are looking for does not exist or has been removed.</p>
        <Link
          to="/stores"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0c2a5e] text-white text-xs font-bold"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to Stores</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1440px] mx-auto px-2 sm:px-6 lg:px-8 py-2 sm:py-4 space-y-3.5 sm:space-y-5 font-sans select-none pb-8">
      {/* Slim Top Breadcrumb & Live Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <Link
          to="/stores"
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-slate-200 text-slate-700 hover:text-[#0c2a5e] hover:border-slate-300 font-bold text-[11px] sm:text-xs shadow-2xs transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>All Official Stores</span>
        </Link>

        <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2.5 py-1 rounded-full">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Open for Orders</span>
        </span>
      </div>

      {/* 1. Store Header Card Filled with Vendor's Uploaded Store Banner */}
      <section className="relative rounded-2xl sm:rounded-3xl overflow-hidden border border-slate-200/80 shadow-sm bg-slate-900 text-white min-h-[145px] sm:min-h-[180px] md:min-h-[195px] flex flex-col justify-end">
        <img
          src={
            getS3ViewUrl(store.banner) ||
            'https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1600&auto=format&fit=crop&q=80'
          }
          alt={`${store.storeName} Banner`}
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src =
              'https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1600&auto=format&fit=crop&q=80';
          }}
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/60 to-slate-950/25" />

        <div className="relative z-10 p-3.5 sm:p-5 md:p-6 flex flex-col lg:flex-row lg:items-end justify-between gap-3.5 sm:gap-5">
          {/* Logo & Store Identity */}
          <div className="flex items-start sm:items-center gap-3 sm:gap-4 min-w-0">
            <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-xl sm:rounded-2xl bg-white p-1 shadow-xl border-2 border-white/90 overflow-hidden shrink-0 relative">
              <img
                src={getS3ViewUrl(store.logo) || 'https://images.unsplash.com/photo-1544717305-2782549b5136?w=200&auto=format&fit=crop&q=80'}
                alt={store.storeName}
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = '/logo.png';
                }}
                className="w-full h-full object-cover rounded-lg sm:rounded-xl"
              />
              <div
                className="absolute bottom-0.5 right-0.5 bg-emerald-500 rounded-full p-0.5 border border-white"
                title="Active Verified Merchant"
              >
                <CheckCircle2 className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-white" />
              </div>
            </div>

            <div className="space-y-1 sm:space-y-1.5 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h1 className="text-base sm:text-2xl md:text-3xl font-black text-white tracking-tight drop-shadow-sm leading-tight truncate max-w-full">
                  {store.storeName}
                </h1>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] sm:text-[11px] font-bold bg-amber-400 text-slate-950 shadow-xs shrink-0">
                  <Crown className="w-2.5 h-2.5 sm:w-3 sm:h-3 fill-slate-950" />
                  <span>Official Flagship</span>
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/90 text-white text-[9.5px] sm:text-[11px] font-extrabold backdrop-blur-xs shrink-0">
                  <CheckCircle2 className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-white" />
                  <span>KYC Verified</span>
                </span>
              </div>

              {store.description && (
                <p className="text-[11px] sm:text-xs md:text-sm text-slate-200 max-w-2xl line-clamp-1 sm:line-clamp-2 drop-shadow-2xs">
                  {store.description}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-1.5 text-[10px] sm:text-xs pt-0.5">
                <span className="font-extrabold text-white bg-white/15 backdrop-blur-md border border-white/20 px-2 py-0.5 rounded-md">
                  {store.category || 'General Store'}
                </span>
                <span className="inline-flex items-center gap-1 font-bold text-amber-200 bg-black/35 backdrop-blur-md border border-white/15 px-2 py-0.5 rounded-md">
                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                  <span>{store.rating || '4.9'} ({store.numReviews || 12} reviews)</span>
                </span>
                <span className="inline-flex items-center gap-1 font-bold text-slate-100 bg-black/35 backdrop-blur-md border border-white/15 px-2 py-0.5 rounded-md">
                  <Package className="w-3 h-3 text-emerald-300" />
                  <span>{products.length} Products</span>
                </span>
              </div>
            </div>
          </div>

          {/* Responsive Action Row */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0 w-full lg:w-auto">
            {store.phone && (
              <a
                href={`tel:${store.phone}`}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] sm:text-xs transition shadow-md active:scale-95 whitespace-nowrap"
              >
                <Phone className="w-3.5 h-3.5 shrink-0" />
                <span>{store.phone}</span>
              </a>
            )}
            {store.email && (
              <a
                href={`mailto:${store.email}`}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-white/95 hover:bg-white text-slate-900 font-bold text-[11px] sm:text-xs transition shadow-md active:scale-95 whitespace-nowrap"
              >
                <Mail className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>Email Store</span>
              </a>
            )}
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-md text-white font-bold text-[11px] sm:text-xs border border-white/25 transition active:scale-95 cursor-pointer shrink-0"
              title="Share Storefront"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. Vendor's Own Hero Carousel Scroller (Compact Home-Style Banner Slider) */}
      {store?._id && (
        <section className="w-full">
          <HeroCarousel endpoint={`/banners/store/${store._id}`} compact />
        </section>
      )}

      {/* 3. Circular Store Category Bubbles (Matching Home.jsx) */}
      {circleCategories.length > 0 && (
        <section className="w-full">
          <div className="flex items-start justify-start md:justify-center gap-3 sm:gap-6 md:gap-8 lg:gap-10 overflow-x-auto scrollbar-none pb-1.5 pt-1 px-1">
            {circleCategories.map((cat) => {
              const isSelected = activeCategory.toLowerCase() === cat.name.toLowerCase();
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setActiveCategory(cat.name);
                    scrollToCatalog();
                  }}
                  className="flex flex-col items-center flex-shrink-0 group text-center w-[60px] sm:w-[76px] md:w-[86px] cursor-pointer"
                >
                  <div
                    className={`w-12 h-12 sm:w-15 sm:h-15 md:w-17 md:h-17 rounded-full ${cat.bgColor} border flex items-center justify-center p-1 sm:p-1.5 shadow-2xs group-hover:scale-108 active:scale-95 transition-all duration-200 overflow-hidden bg-slate-50 ${
                      isSelected ? 'ring-2 ring-[#0f8a48] ring-offset-2' : ''
                    }`}
                  >
                    <img
                      src={cat.img}
                      alt={cat.name}
                      className="w-full h-full object-contain filter drop-shadow-xs group-hover:scale-115 transition-transform duration-300"
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = '/logo.png';
                      }}
                    />
                  </div>
                  <span
                    className={`text-[10px] sm:text-xs font-semibold mt-1 leading-tight line-clamp-2 px-0.5 transition-colors ${
                      isSelected ? 'text-[#0f8a48] font-bold' : 'text-slate-800 group-hover:text-[#0f8a48]'
                    }`}
                  >
                    {cat.name}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setActiveCategory('All');
                scrollToCatalog();
              }}
              className="flex flex-col items-center flex-shrink-0 group text-center w-[60px] sm:w-[76px] md:w-[86px] cursor-pointer"
            >
              <div
                className={`w-12 h-12 sm:w-15 sm:h-15 md:w-17 md:h-17 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center p-1.5 shadow-2xs group-hover:scale-108 active:scale-95 transition-all ${
                  activeCategory === 'All' ? 'ring-2 ring-[#0f8a48] ring-offset-2' : ''
                }`}
              >
                <LayoutGrid className="w-4 h-4 sm:w-5 sm:h-5 text-slate-700 group-hover:text-[#0f8a48] transition-colors" />
              </div>
              <span
                className={`text-[10px] sm:text-xs font-semibold mt-1 leading-tight line-clamp-2 px-0.5 ${
                  activeCategory === 'All' ? 'text-[#0f8a48] font-bold' : 'text-slate-800 group-hover:text-[#0f8a48]'
                }`}
              >
                All Items
              </span>
            </button>
          </div>
        </section>
      )}

      {/* 4. Top Store Category Spotlights (Matching Home.jsx 2-card spotlight) */}
      {categoryStats.length >= 2 && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-2 sm:gap-4">
          {categoryStats.slice(0, 2).map((cat, idx) => (
            <div
              key={cat.name}
              className={`rounded-xl sm:rounded-2xl p-3 sm:p-5 border flex items-center justify-between shadow-2xs relative overflow-hidden group ${
                idx === 0
                  ? 'bg-gradient-to-r from-amber-50 to-orange-100/70 border-amber-200/80'
                  : 'bg-gradient-to-r from-blue-50 to-indigo-100/70 border-blue-200/80'
              }`}
            >
              <div className="space-y-1 z-10 max-w-[65%]">
                <span
                  className={`text-[8.5px] sm:text-[9.5px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full inline-block ${
                    idx === 0
                      ? 'text-amber-800 bg-amber-200/80'
                      : 'text-blue-800 bg-blue-200/80'
                  }`}
                >
                  {cat.count} {cat.count === 1 ? 'Product' : 'Products'} in Store
                </span>
                <h3 className="text-sm sm:text-lg font-black text-slate-900 tracking-tight leading-tight">
                  {cat.name}
                </h3>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCategory(cat.name);
                      scrollToCatalog();
                    }}
                    className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-white font-bold text-[9.5px] sm:text-xs shadow-xs transition cursor-pointer ${
                      idx === 0
                        ? 'bg-slate-900 hover:bg-slate-800'
                        : 'bg-[#0f8a48] hover:bg-[#0c723b]'
                    }`}
                  >
                    <span>Explore {cat.name}</span>
                    <ChevronRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <div
                className={`w-20 sm:w-28 h-20 sm:h-28 rounded-xl overflow-hidden shadow-xs flex-shrink-0 border bg-white p-1 ${
                  idx === 0 ? 'border-amber-200' : 'border-blue-200'
                }`}
              >
                <img
                  src={cat.img || '/logo.png'}
                  alt={cat.name}
                  className="w-full h-full object-contain rounded-lg group-hover:scale-108 transition-transform duration-300"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = '/logo.png';
                  }}
                />
              </div>
            </div>
          ))}
        </section>
      )}

      {/* 5. Deals & Offers Section (Matching Home.jsx when vendor has discounted products) */}
      {dealProducts.length > 0 && normalizedProducts.length >= 6 && (
        <section className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[#0f8a48] text-[9.5px] sm:text-xs font-black uppercase tracking-wider">
                Hot Deals
              </span>
              <h2 className="text-sm sm:text-lg font-black text-slate-900 tracking-tight">
                Store Deals &amp; Offers
              </h2>
            </div>
            <button
              type="button"
              onClick={scrollToCatalog}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#0f8a48] hover:text-[#0c723b] hover:underline flex-shrink-0 cursor-pointer"
            >
              <span>View All</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-3 pt-0.5">
            {dealProducts.map(renderProductCard)}
          </div>
        </section>
      )}

      {/* 6. Explore Store Catalog (Home-style header, search, pills, 2/3/4/6-col borderless grid) */}
      <section id="store-products" className="space-y-2.5 sm:space-y-3 pt-1">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 px-0.5">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-[#0f8a48] text-[9px] sm:text-[10px] font-black uppercase tracking-wider mb-0.5">
              <Sparkles className="w-3 h-3 text-amber-500 fill-amber-400" />
              <span>Official Store Catalog ({products.length} {products.length === 1 ? 'Product' : 'Products'})</span>
            </div>
            <h2 className="text-sm sm:text-lg md:text-xl font-black text-slate-900 tracking-tight">
              Explore {store.storeName} Products
            </h2>
          </div>

          {/* Search & Sort Controls (Responsive) */}
          {products.length > 0 && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search inside store..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-full bg-white border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#0f8a48]"
                />
              </div>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="px-3 py-1.5 rounded-full bg-white border border-slate-200 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0f8a48] cursor-pointer"
                aria-label="Sort store products"
              >
                <option value="newest">Newest First</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="rating">Top Rated</option>
              </select>
            </div>
          )}
        </div>

        {/* Category Filter Pills (Matching Home.jsx) */}
        {categoryStats.length > 0 && (
          <div className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
            {['All', ...categoryStats.map((c) => c.name)].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`px-2.5 sm:px-3 py-1 rounded-full text-[10.5px] sm:text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  activeCategory === cat
                    ? 'bg-[#0f8a48] text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}

        {/* Store Product Grid */}
        {products.length === 0 ? (
          <div className="text-center py-10 sm:py-12 bg-white rounded-2xl sm:rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-2xs space-y-2.5">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <Package className="w-6 h-6" />
            </div>
            <h3 className="text-sm sm:text-base font-black text-slate-900">No Products Listed Yet</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {store.storeName} has not added products to their storefront catalog yet. Check back soon or browse other verified stores.
            </p>
            <div className="pt-1">
              <Link
                to="/products"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0f8a48] hover:bg-[#0c723b] text-white font-bold text-xs shadow-xs transition"
              >
                <span>Browse All Marketplace Products</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="p-6 text-center bg-white rounded-2xl border border-slate-200 text-xs text-slate-500 space-y-2">
            <p>No products in {store.storeName} match your current search or category filter.</p>
            <button
              type="button"
              onClick={() => {
                setActiveCategory('All');
                setSearchQuery('');
              }}
              className="px-3.5 py-1.5 rounded-full bg-[#0f8a48] text-white font-bold text-xs cursor-pointer"
            >
              Show All Store Products
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-3 pt-0.5">
            {filteredProducts.map(renderProductCard)}
          </div>
        )}
      </section>

      {/* 7. Store Customer Product Reviews (Matching Home.jsx) */}
      {storeReviews.length > 0 && (
        <section className="space-y-3 pt-3 border-t border-slate-200">
          <div className="text-center space-y-1 max-w-xl mx-auto">
            <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[9.5px] sm:text-xs font-black uppercase tracking-wider">
              <Star className="w-3 h-3 text-amber-500 fill-amber-400" />
              <span>Store Customer Reviews ({storeReviews.length})</span>
            </div>
          </div>

          <div className="relative">
            {storeReviews.length > 1 && (
              <div className="flex items-center justify-between mb-2 px-1">
                <span className="text-[9.5px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Review {(reviewIndex % storeReviews.length) + 1} of {storeReviews.length}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setReviewIndex((prev) =>
                        prev === 0 ? storeReviews.length - 1 : prev - 1
                      )
                    }
                    className="w-6 h-6 sm:w-8 sm:h-8 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center transition shadow-2xs cursor-pointer"
                    title="Previous"
                  >
                    <ChevronLeft className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setReviewIndex((prev) => (prev + 1) % storeReviews.length)
                    }
                    className="w-6 h-6 sm:w-8 sm:h-8 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center transition shadow-2xs cursor-pointer"
                    title="Next"
                  >
                    <ChevronRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 sm:gap-4">
              {storeReviews.slice(0, 3).map((_, offset) => {
                const idx = (reviewIndex + offset) % storeReviews.length;
                const t = storeReviews[idx];
                return (
                  <div
                    key={`${t.id}-${idx}`}
                    className="bg-white rounded-xl border border-slate-200/80 shadow-2xs p-3 sm:p-4 flex flex-col justify-between space-y-2"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-bold text-xs text-slate-900 truncate">{t.name}</h4>
                        <Quote className="w-3.5 h-3.5 text-amber-400/40 flex-shrink-0" />
                      </div>

                      <div className="flex items-center justify-between gap-1">
                        <div className="flex text-amber-400 flex-shrink-0">
                          {[...Array(Math.min(5, Math.max(1, Math.round(t.rating))))].map((_, i) => (
                            <Star key={i} className="w-2.5 h-2.5 fill-amber-400" />
                          ))}
                        </div>
                        <Link
                          to={`/products/${t.productId}`}
                          className="text-[9px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200/60 px-1.5 py-0.5 rounded truncate max-w-[150px] hover:underline"
                        >
                          {t.itemPurchased}
                        </Link>
                      </div>

                      {t.comment && (
                        <p className="text-[11px] text-slate-600 leading-relaxed italic line-clamp-3">
                          "{t.comment}"
                        </p>
                      )}
                    </div>

                    {t.date && (
                      <div className="pt-1 border-t border-slate-100 text-[9.5px] text-slate-400 font-medium">
                        {t.date}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* 8. Responsive Store Assurance Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 pt-2">
        <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200/80 p-3 sm:p-4 flex items-center gap-2.5 shadow-2xs">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#0f8a48] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-black text-slate-900 truncate">KYC Verified Store</p>
            <p className="text-[9.5px] sm:text-[11px] text-slate-500 truncate">100% Authentic Merchant</p>
          </div>
        </div>

        <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200/80 p-3 sm:p-4 flex items-center gap-2.5 shadow-2xs">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
            <Truck className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-black text-slate-900 truncate">Express Dispatch</p>
            <p className="text-[9.5px] sm:text-[11px] text-slate-500 truncate">Pan-India Tracked Delivery</p>
          </div>
        </div>

        <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200/80 p-3 sm:p-4 flex items-center gap-2.5 shadow-2xs">
          <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <RotateCcw className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-black text-slate-900 truncate">Easy Returns</p>
            <p className="text-[9.5px] sm:text-[11px] text-slate-500 truncate">Hassle-Free Support</p>
          </div>
        </div>

        <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200/80 p-3 sm:p-4 flex items-center gap-2.5 shadow-2xs">
          <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center shrink-0">
            <Crown className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-black text-slate-900 truncate">Direct From Seller</p>
            <p className="text-[9.5px] sm:text-[11px] text-slate-500 truncate">Zero Middleman Markup</p>
          </div>
        </div>
      </section>
    </div>
  );
};

export default StoreDetail;
