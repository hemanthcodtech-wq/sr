import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Truck,
  Headphones,
  LayoutGrid,
  Crown,
  ShoppingCart,
  Star,
  CheckCircle2,
  Quote,
  Sparkles,
  Flame,
  RotateCcw,
  Tag,
  Zap,
  Store as StoreIcon,
} from 'lucide-react';
import HeroCarousel from '../components/HeroCarousel';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import api from '../services/api';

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

const Home = () => {
  const { addToCart } = useCart();
  const { showToast } = useToast();

  const [products, setProducts] = useState([]);
  const [totalProducts, setTotalProducts] = useState(0);
  const [stores, setStores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeCatalogTab, setActiveCatalogTab] = useState('All');
  const [testimonialIndex, setTestimonialIndex] = useState(0);
  const storesContainerRef = useRef(null);
  const [isStorePaused, setIsStorePaused] = useState(false);

  // Extract real customer reviews from database products
  const dbReviews = useMemo(() => {
    const collected = [];
    products.forEach((p) => {
      if (Array.isArray(p.rawReviews)) {
        p.rawReviews.forEach((r, rIdx) => {
          if (r && (r.comment || r.rating)) {
            collected.push({
              id: r._id || `${p._id}-rev-${rIdx}`,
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

  // Auto-rotate real database reviews carousel every 5 seconds
  useEffect(() => {
    if (dbReviews.length <= 1) return;
    const interval = setInterval(() => {
      setTestimonialIndex((prev) => (prev + 1) % dbReviews.length);
    }, 5000);
    return () => clearInterval(interval);
  }, [dbReviews.length]);

  // Fetch only REAL products and stores directly from the MongoDB database
  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);

        // 1. Fetch real products from database
        const prodRes = await api.get('/products?limit=50');
        if (prodRes.data?.success && Array.isArray(prodRes.data.products)) {
          const mapped = prodRes.data.products.map((p) => {
            const basePrice = Number(p.price || 0);
            const rawDiscount = Number(p.discountPrice || 0);
            const hasDiscount = rawDiscount > 0 && rawDiscount < basePrice;
            const sellingPrice = hasDiscount ? rawDiscount : basePrice;
            const discountPercent = hasDiscount
              ? Math.round(((basePrice - rawDiscount) / basePrice) * 100)
              : 0;

            return {
              _id: p._id,
              title: p.title,
              description: p.description || '',
              vendorName: p.store?.storeName || p.vendor?.name || '',
              price: basePrice,
              discountPrice: sellingPrice,
              hasDiscount,
              discountPercent,
              category: p.category || '',
              tags: Array.isArray(p.tags) ? p.tags : [],
              isFeatured: Boolean(p.isFeatured),
              stock: Number(p.stock ?? 0),
              rating: Number(p.rating || 0),
              reviews: Number(p.numReviews || p.reviews?.length || 0),
              rawReviews: Array.isArray(p.reviews) ? p.reviews : [],
              image: p.images?.[0] || '/logo.png',
              createdAt: p.createdAt,
            };
          });
          setProducts(mapped);
          setTotalProducts(Number(prodRes.data.total ?? mapped.length));
        }

        // 2. Fetch real active stores from database
        try {
          const storeRes = await api.get('/vendors/public-stores');
          if (storeRes.data?.success && Array.isArray(storeRes.data.stores)) {
            setStores(storeRes.data.stores);
          }
        } catch (storeErr) {
          console.warn('Could not fetch stores:', storeErr.message);
        }
      } catch (err) {
        console.error('Failed to fetch database products:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const handleQuickAdd = (product) => {
    addToCart(product, 1);
  };

  // Unique categories derived strictly from real database products
  const dynamicCategories = useMemo(() => {
    return Array.from(new Set(products.map((p) => p.category).filter(Boolean)));
  }, [products]);

  // Map each DB category to its real product image & count from database
  const categoryStats = useMemo(() => {
    const map = {};
    products.forEach((p) => {
      if (!p.category) return;
      if (!map[p.category]) {
        map[p.category] = { name: p.category, img: p.image, count: 0 };
      }
      map[p.category].count += 1;
    });
    return Object.values(map);
  }, [products]);

  // Circular categories strictly from database categories & their real product images
  const circleCategories = useMemo(() => {
    return categoryStats.slice(0, 7).map((cat, idx) => ({
      id: `cat_${idx}`,
      name: cat.name,
      query: cat.name,
      bgColor: categoryBgColors[idx % categoryBgColors.length],
      img: cat.img || '/logo.png',
    }));
  }, [categoryStats]);

  // Vendors strictly from real database stores
  const displayVendors = useMemo(() => {
    return stores.map((s) => {
      const vendorId = s.vendor?._id || s.vendor || s._id;
      return {
        id: s._id,
        name: s.storeName,
        productsCount: `${s.productCount ?? 0} Products`,
        logo: s.logo || '',
        rating: Number(s.rating || 0),
        badge: (s.storeName || 'ST').substring(0, 2).toUpperCase(),
        link: `/stores/${vendorId}`,
      };
    });
  }, [stores]);

  // Looping vendors list only when multiple real stores exist
  const infiniteVendors = useMemo(() => {
    if (displayVendors.length <= 1) return displayVendors;
    return [...displayVendors, ...displayVendors];
  }, [displayVendors]);

  // Continuous silky smooth auto-scroll for Verified Marketplace Stores
  useEffect(() => {
    const el = storesContainerRef.current;
    if (!el || isStorePaused || !infiniteVendors || infiniteVendors.length <= 1) return;

    let animId;
    let lastTime = performance.now();
    const speed = 1.4; // increased scrolling speed (~85-90px per second)

    const scrollLoop = (now) => {
      const delta = (now - lastTime) / 16.67;
      lastTime = now;

      if (!isStorePaused && el) {
        const halfWidth = el.scrollWidth / 2;
        if (halfWidth > 0 && el.scrollLeft >= halfWidth) {
          // Seamless wrapping without any visual jump
          el.scrollLeft = el.scrollLeft - halfWidth;
        } else if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 2) {
          el.scrollLeft = 0;
        } else {
          el.scrollLeft += speed * Math.min(delta, 2);
        }
      }

      animId = requestAnimationFrame(scrollLoop);
    };

    animId = requestAnimationFrame(scrollLoop);

    return () => {
      if (animId) cancelAnimationFrame(animId);
    };
  }, [isStorePaused, infiniteVendors]);

  // Tagged product rows strictly from real database fields (up to 6 each)
  const taggedSections = useMemo(() => {
    if (!products.length) return [];

    const deals = products
      .filter((p) => p.hasDiscount || p.tags.some((t) => /deal|offer|sale/i.test(t)))
      .slice(0, 6);

    const trendingTagged = products.filter((p) => p.tags.some((t) => /trend/i.test(t)));
    const trending = (trendingTagged.length ? trendingTagged : [...products].sort((a, b) => b.rating - a.rating)).slice(0, 6);

    const topTagged = products.filter((p) => p.tags.some((t) => /best|top|seller/i.test(t)));
    const topSelling = (topTagged.length ? topTagged : [...products].sort((a, b) => b.reviews - a.reviews)).slice(0, 6);

    const newArrivals = [...products]
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .slice(0, 6);

    return [
      { id: 'deals', title: 'Deals & Offers', badge: 'Hot Deals', items: deals, link: '/products' },
      { id: 'trending', title: 'Trending Products', badge: 'Trending Now', items: trending, link: '/products?sort=rating' },
      { id: 'top-selling', title: 'Top Selling', badge: 'Best Sellers', items: topSelling, link: '/products' },
      { id: 'new-arrivals', title: 'New Products', badge: 'Just Arrived', items: newArrivals, link: '/products' },
    ].filter((sec) => sec.items.length > 0);
  }, [products]);

  const gridColsClass = 'grid grid-cols-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-1.5 sm:gap-3 pt-0.5';

  const renderProductCard = (product) => (
    <div
      key={product._id}
      className="bg-white rounded-lg sm:rounded-xl border border-slate-200/90 shadow-2xs hover:shadow-md transition-all duration-200 p-1.5 sm:p-2.5 flex flex-col justify-between group relative"
    >
      <div className="w-full h-20 sm:h-28 md:h-36 overflow-hidden rounded-md bg-[#f8fafc] flex items-center justify-center p-1 relative mb-1 sm:mb-1.5">
        <Link to={`/products/${product._id}`} className="w-full h-full flex items-center justify-center">
          <img
            src={product.image}
            alt={product.title}
            className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300 filter drop-shadow-xs"
            loading="lazy"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = '/logo.png';
            }}
          />
        </Link>

        {product.discountPercent > 0 && (
          <span className="absolute top-0.5 left-0.5 bg-[#e11d48] text-white text-[6.5px] sm:text-[8px] font-black px-1 py-0.2 rounded shadow-2xs leading-none">
            {product.discountPercent}% OFF
          </span>
        )}
      </div>

      <div className="space-y-0.5 sm:space-y-1 mb-1 sm:mb-1.5 flex-1 flex flex-col justify-between">
        {product.category && (
          <span className="text-[7.5px] sm:text-[9px] font-bold uppercase tracking-wide text-slate-400 truncate">
            {product.category}
          </span>
        )}

        <Link
          to={`/products/${product._id}`}
          className="text-[10.5px] sm:text-sm font-semibold text-slate-800 hover:text-[#0f8a48] line-clamp-2 transition block leading-tight h-[28px] sm:h-[38px] overflow-hidden"
          title={product.title}
        >
          {product.title}
        </Link>

        <div className="flex items-center justify-between gap-0.5 pt-0.5">
          <div className="flex items-baseline gap-1">
            <span className="text-xs sm:text-base font-extrabold text-slate-900 leading-none">
              ₹{product.discountPrice.toLocaleString('en-IN')}
            </span>
            {product.hasDiscount && (
              <span className="text-[9px] sm:text-xs text-slate-400 line-through font-medium hidden sm:inline">
                ₹{product.price.toLocaleString('en-IN')}
              </span>
            )}
          </div>
          {product.rating > 0 && (
            <span className="inline-flex items-center gap-0.5 bg-[#0f8a48] text-white text-[8px] sm:text-[10px] font-bold px-1 sm:px-1.5 py-0.5 rounded flex-shrink-0 leading-none">
              <span>★</span>
              <span>{product.rating}</span>
              {product.reviews > 0 && (
                <span className="hidden sm:inline opacity-90">({product.reviews})</span>
              )}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between text-[8px] sm:text-[10px] pt-0.5 leading-none gap-1">
          <span
            className={`font-bold px-1 sm:px-1.5 py-0.5 rounded ${
              product.stock > 0
                ? 'text-emerald-700 bg-emerald-50'
                : 'text-rose-700 bg-rose-50'
            }`}
          >
            {product.stock > 0 ? `In Stock (${product.stock})` : 'Out of Stock'}
          </span>
          {product.vendorName && (
            <span className="text-slate-400 truncate max-w-[45%] hidden sm:inline">
              {product.vendorName}
            </span>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={() => handleQuickAdd(product)}
        disabled={product.stock === 0}
        className={`w-full h-7 sm:h-9 rounded-md text-[10px] sm:text-sm font-bold flex items-center justify-center gap-1 transition shadow-2xs mt-0.5 ${
          product.stock === 0
            ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
            : 'bg-[#0f8a48] hover:bg-[#0c723b] active:scale-95 text-white cursor-pointer'
        }`}
      >
        <ShoppingCart className="w-3 h-3 sm:w-3.5 sm:h-3.5 flex-shrink-0" />
        <span className="sm:hidden">{product.stock === 0 ? 'Sold Out' : 'Add'}</span>
        <span className="hidden sm:inline">{product.stock === 0 ? 'Out of Stock' : 'Add to Cart'}</span>
      </button>
    </div>
  );

  // Filter products by category
  const filteredProducts = useMemo(() => {
    if (activeCatalogTab === 'All') return products;
    return products.filter(
      (p) => p.category && p.category.toLowerCase().includes(activeCatalogTab.toLowerCase())
    );
  }, [products, activeCatalogTab]);

  return (
    <div className="w-full max-w-[1440px] mx-auto px-2 sm:px-6 lg:px-8 py-2 sm:py-5 space-y-3.5 sm:space-y-6 select-none pb-6">
      
      {/* 1. Full-Width Hero Slider (Minimized height on mobile like svworks.com.in) */}
      <section className="w-full">
        <HeroCarousel />
      </section>

      {/* 2. Circular Category Bubbles (Centered with comfortable spacing, eliminating wide empty gaps) */}
      <section className="w-full">
        <div className="flex items-start justify-start md:justify-center gap-3 sm:gap-6 md:gap-8 lg:gap-10 overflow-x-auto scrollbar-none pb-1.5 pt-1 px-1">
          {circleCategories.map((cat) => (
            <Link
              key={cat.id}
              to={`/products?category=${encodeURIComponent(cat.query)}`}
              className="flex flex-col items-center flex-shrink-0 group text-center w-[60px] sm:w-[76px] md:w-[86px]"
            >
              <div
                className={`w-12 h-12 sm:w-15 sm:h-15 md:w-17 md:h-17 rounded-full ${cat.bgColor} border flex items-center justify-center p-1 sm:p-1.5 shadow-2xs group-hover:scale-108 active:scale-95 transition-all duration-200 overflow-hidden bg-slate-50`}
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
              <span className="text-[10px] sm:text-xs font-semibold text-slate-800 group-hover:text-[#0f8a48] mt-1 leading-tight line-clamp-2 px-0.5 transition-colors">
                {cat.name}
              </span>
            </Link>
          ))}

          {/* More Categories Bubble */}
          <Link
            to="/products"
            className="flex flex-col items-center flex-shrink-0 group text-center w-[60px] sm:w-[76px] md:w-[86px]"
          >
            <div className="w-12 h-12 sm:w-15 sm:h-15 md:w-17 md:h-17 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center p-1.5 shadow-2xs group-hover:scale-108 active:scale-95 transition-all">
              <LayoutGrid className="w-4 h-4 sm:w-5 sm:h-5 text-slate-700 group-hover:text-[#0f8a48] transition-colors" />
            </div>
            <span className="text-[10px] sm:text-xs font-semibold text-slate-800 group-hover:text-[#0f8a48] mt-1 leading-tight line-clamp-2 px-0.5">
              All Items
            </span>
          </Link>
        </div>
      </section>

      {/* 3. Featured Vendors Section - Automatic Scrollable Slider */}
      {displayVendors.length > 0 && (
        <section className="space-y-1.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs sm:text-base font-black text-slate-900 tracking-tight flex items-center gap-1.5">
              <StoreIcon className="w-3.5 h-3.5 text-[#0f8a48]" />
              <span>Verified Marketplace Stores</span>
            </h2>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  storesContainerRef.current?.scrollBy({ left: -140, behavior: 'smooth' });
                }}
                className="w-5.5 h-5.5 sm:w-6.5 sm:h-6.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center transition shadow-2xs cursor-pointer active:scale-95"
                title="Scroll Left"
                aria-label="Previous Stores"
              >
                <ChevronLeft className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  storesContainerRef.current?.scrollBy({ left: 140, behavior: 'smooth' });
                }}
                className="w-5.5 h-5.5 sm:w-6.5 sm:h-6.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center transition shadow-2xs cursor-pointer active:scale-95"
                title="Scroll Right"
                aria-label="Next Stores"
              >
                <ChevronRight className="w-3 h-3" />
              </button>
              <Link
                to="/stores"
                className="text-[10.5px] sm:text-xs font-bold text-[#0f8a48] hover:text-[#0c723b] hover:underline flex items-center gap-0.5 transition ml-1"
              >
                <span>View All</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
          </div>

          <div
            ref={storesContainerRef}
            onMouseEnter={() => setIsStorePaused(true)}
            onMouseLeave={() => setIsStorePaused(false)}
            onTouchStart={() => setIsStorePaused(true)}
            onTouchEnd={() => setIsStorePaused(false)}
            className="flex items-stretch gap-2 sm:gap-3 overflow-x-auto scrollbar-none pb-1 pt-0.5 px-0.5 select-none"
          >
            {infiniteVendors.map((vendor, idx) => (
              <div
                key={`${vendor.id}-${idx}`}
                className="bg-white rounded-lg sm:rounded-2xl border border-slate-200/90 shadow-2xs hover:shadow-sm transition-all duration-200 p-2 sm:p-3 flex flex-col items-center justify-between text-center flex-shrink-0 w-[95px] sm:w-[135px] group"
              >
                <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-full bg-slate-900 text-amber-400 border border-slate-200 flex items-center justify-center font-black shadow-xs mb-1 group-hover:scale-108 transition-transform overflow-hidden">
                  {vendor.logo ? (
                    <img src={vendor.logo} alt={vendor.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="flex flex-col items-center justify-center">
                      <Crown className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                      <span className="text-[6.5px] font-black">{vendor.badge}</span>
                    </div>
                  )}
                </div>

                <h3 className="text-[10px] sm:text-xs font-bold text-slate-900 line-clamp-1 group-hover:text-[#0f8a48] transition-colors leading-tight">
                  {vendor.name}
                </h3>

                <p className="text-[8.5px] sm:text-[10px] text-slate-500 mt-0.5 mb-1.5">
                  {vendor.productsCount}
                </p>

                <Link
                  to={vendor.link}
                  className="w-full py-1 px-2 rounded-md sm:rounded-full bg-[#0f8a48] hover:bg-[#0c723b] active:scale-95 text-white font-bold text-[8.5px] sm:text-xs transition-all shadow-xs text-center"
                >
                  Visit Shop
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 5. Top Database Category Highlights */}
      {categoryStats.length > 0 && (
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
                  className={`text-[8.5px] sm:text-[9.5px] font-black uppercase tracking-wider px-2 py-0.2 rounded-full inline-block ${
                    idx === 0
                      ? 'text-amber-800 bg-amber-200/80'
                      : 'text-blue-800 bg-blue-200/80'
                  }`}
                >
                  {cat.count} {cat.count === 1 ? 'Product' : 'Products'} Available
                </span>
                <h3 className="text-sm sm:text-lg font-black text-slate-900 tracking-tight leading-tight">
                  {cat.name}
                </h3>
                <div className="pt-1">
                  <Link
                    to={`/products?category=${encodeURIComponent(cat.name)}`}
                    className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-white font-bold text-[9.5px] sm:text-xs shadow-xs transition ${
                      idx === 0
                        ? 'bg-slate-900 hover:bg-slate-800'
                        : 'bg-[#0f8a48] hover:bg-[#0c723b]'
                    }`}
                  >
                    <span>Explore {cat.name}</span>
                    <ChevronRight className="w-3 h-3" />
                  </Link>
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

      {/* 7. ALL REAL DATABASE PRODUCTS (Dense compact layout matching svworks.com.in .sf-pc card style)
          Minimised height allows 4-6 products to be visible on screen simultaneously */}
      {/* 6.5. Tagged Product Sections (Top Sellers, Offers, Trending, Deals) */}
      {!loading &&
        taggedSections.map((section) => (
          <React.Fragment key={section.id}>
            {section.id === 'new-arrivals' && (
              <section className="pt-2">
                <div className="group relative w-full overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-br from-[#061529] via-[#0b2752] to-[#0f8a48] text-white p-3.5 sm:p-6 lg:p-8 shadow-xl hover:shadow-2xl border border-emerald-400/25 transition-all duration-300">
                  {/* Ambient Glow Orbs & Grid Texture */}
                  <div className="pointer-events-none absolute -top-20 -left-20 h-64 w-64 rounded-full bg-emerald-400/20 blur-3xl transition-transform duration-700 group-hover:scale-110" />
                  <div className="pointer-events-none absolute -bottom-24 -right-16 h-72 w-72 rounded-full bg-amber-400/20 blur-3xl transition-transform duration-700 group-hover:scale-110" />
                  <div
                    className="pointer-events-none absolute inset-0 opacity-10"
                    style={{
                      backgroundImage:
                        'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.6) 1px, transparent 0)',
                      backgroundSize: '20px 20px',
                    }}
                  />

                  <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 items-center gap-3 sm:gap-5 lg:gap-8">
                    {/* Top/Left: Compact Illustration on Mobile, Full on Desktop */}
                    <div className="lg:col-span-4 flex items-center justify-center">
                      <div className="relative w-full max-w-[165px] sm:max-w-[260px] lg:max-w-[300px] rounded-xl sm:rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-2 sm:p-4 shadow-inner transition-transform duration-500 group-hover:-translate-y-1">
                        {/* Floating Verified Badge */}
                        <div className="absolute -top-2 -right-2 flex items-center gap-1 rounded-full bg-emerald-500 px-2 py-0.5 text-[8.5px] sm:text-[10px] font-black text-white shadow-lg">
                          <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping" />
                          <span>LIVE STORE</span>
                        </div>

                        {/* Floating Growth Pill */}
                        <div className="absolute -bottom-2 -left-2 flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[8.5px] sm:text-[10px] font-black text-slate-950 shadow-lg transition-transform duration-500 group-hover:translate-x-1">
                          <Zap className="w-2.5 h-2.5 sm:w-3 sm:h-3 fill-slate-950" />
                          <span>Fast Payouts</span>
                        </div>

                        {/* Vector Storefront Illustration */}
                        <svg
                          viewBox="0 0 260 140"
                          className="w-full h-16 sm:h-auto drop-shadow-md"
                          fill="none"
                          xmlns="http://www.w3.org/2000/svg"
                          aria-hidden="true"
                        >
                          {/* Store Awning */}
                          <path d="M28 44L42 18H218L232 44H28Z" fill="#FBBF24" />
                          <path d="M28 44C28 51 37 56 45 56C53 56 62 51 62 44H28Z" fill="#F59E0B" />
                          <path d="M62 44C62 51 71 56 79 56C87 56 96 51 96 44H62Z" fill="#FEF3C7" />
                          <path d="M96 44C96 51 105 56 113 56C121 56 130 51 130 44H96Z" fill="#F59E0B" />
                          <path d="M130 44C130 51 139 56 147 56C155 56 164 51 164 44H130Z" fill="#FEF3C7" />
                          <path d="M164 44C164 51 173 56 181 56C189 56 198 51 198 44H164Z" fill="#F59E0B" />
                          <path d="M198 44C198 51 207 56 215 56C223 56 232 51 232 44H198Z" fill="#FEF3C7" />

                          {/* Store Body */}
                          <rect x="38" y="54" width="184" height="70" rx="8" fill="#F8FAFC" />
                          {/* Display Window + Growth Chart */}
                          <rect x="52" y="66" width="96" height="44" rx="6" fill="#E2E8F0" />
                          <path
                            d="M60 100L78 88L96 94L116 74L138 78"
                            stroke="#0F8A48"
                            strokeWidth="3.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          <circle cx="138" cy="78" r="4" fill="#0F8A48" />
                          {/* Door */}
                          <rect x="162" y="66" width="44" height="58" rx="6" fill="#0C2A5E" />
                          <circle cx="170" cy="96" r="2.5" fill="#FBBF24" />
                          {/* Floating Sparkles */}
                          <circle cx="20" cy="30" r="3" fill="#34D399" />
                          <circle cx="242" cy="26" r="4" fill="#FBBF24" />
                          <circle cx="244" cy="98" r="2.5" fill="#6EE7B7" />
                        </svg>
                      </div>
                    </div>

                    {/* Center: Value Proposition & Perks */}
                    <div className="lg:col-span-5 space-y-1.5 sm:space-y-2.5 text-center lg:text-left">
                      <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[9.5px] sm:text-xs font-black uppercase tracking-wider shadow-sm">
                        <Crown className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                        <span>Merchant Partner Plan</span>
                      </div>

                      <h2 className="text-base sm:text-2xl lg:text-3xl font-black tracking-tight leading-snug">
                        Purchase the Merchant Plan &amp; Become Our Seller
                      </h2>

                      <p className="hidden sm:block text-xs sm:text-sm text-slate-200 leading-relaxed max-w-xl mx-auto lg:mx-0">
                        Launch your own verified storefront, list unlimited products, and reach thousands of daily shoppers across India.
                      </p>

                      <div className="flex flex-wrap items-center justify-center lg:justify-start gap-1.5 sm:gap-2 pt-0.5">
                        <span className="inline-flex items-center gap-1 rounded-md sm:rounded-lg bg-white/10 border border-white/15 px-2 py-0.5 sm:px-2.5 sm:py-1 text-[9.5px] sm:text-xs font-semibold text-emerald-100">
                          <StoreIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300" />
                          <span>Verified Storefront</span>
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md sm:rounded-lg bg-white/10 border border-white/15 px-2 py-0.5 sm:px-2.5 sm:py-1 text-[9.5px] sm:text-xs font-semibold text-emerald-100">
                          <CheckCircle2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-300" />
                          <span>Unlimited Listings</span>
                        </span>
                        <span className="hidden sm:inline-flex items-center gap-1 rounded-lg bg-white/10 border border-white/15 px-2.5 py-1 text-xs font-semibold text-emerald-100">
                          <ShieldCheck className="w-3.5 h-3.5 text-amber-300" />
                          <span>Seller Support</span>
                        </span>
                      </div>
                    </div>

                    {/* Right: Frosted Price Card & CTA (horizontal compact on mobile, stacked on desktop) */}
                    <div className="lg:col-span-3">
                      <div className="rounded-xl sm:rounded-2xl bg-white/12 backdrop-blur-md border border-white/20 px-3.5 py-2.5 sm:p-5 flex flex-row lg:flex-col items-center justify-between lg:justify-center gap-3 text-left lg:text-center shadow-lg transition-all duration-300 group-hover:bg-white/15 group-hover:border-amber-300/50">
                        <div>
                          <div className="text-[9px] sm:text-xs uppercase tracking-widest text-amber-300 font-black">
                            One-Time Plan
                          </div>
                          <div className="text-2xl sm:text-4xl font-black text-white leading-none mt-0.5">
                            ₹999
                          </div>
                          <div className="hidden sm:block text-[10.5px] text-emerald-200 font-medium mt-1">
                            Instant Seller Dashboard Access
                          </div>
                        </div>

                        <Link
                          to="/vendor/register"
                          className="lg:w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 sm:px-5 sm:py-3 rounded-lg sm:rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 hover:from-amber-300 hover:to-yellow-200 text-slate-950 font-black text-xs sm:text-sm shadow-lg hover:shadow-amber-400/30 transition-all duration-200 active:scale-95 whitespace-nowrap"
                        >
                          <span>Become a Seller</span>
                          <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 transition-transform duration-200 group-hover:translate-x-1" />
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}
            <section className="space-y-2.5 pt-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[#0f8a48] text-[9.5px] sm:text-xs font-black uppercase tracking-wider">
                    {section.badge}
                  </span>
                  <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                    {section.title}
                  </h2>
                </div>
                <Link
                  to={section.link}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#0f8a48] hover:text-[#0c723b] hover:underline flex-shrink-0"
                >
                  <span>View More</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              <div className={gridColsClass}>{section.items.map(renderProductCard)}</div>
            </section>
          </React.Fragment>
        ))}

      {/* 7. Explore Products Section */}
      <section className="space-y-2.5 pt-1">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 px-1">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2 py-0.2 rounded-full bg-emerald-50 border border-emerald-200/80 text-[#0f8a48] text-[9px] sm:text-[10px] font-black uppercase tracking-wider mb-0.5">
              <Sparkles className="w-3 h-3 text-amber-500 fill-amber-400" />
              <span>Live Catalog ({totalProducts.toLocaleString('en-IN')} Products in Database)</span>
            </div>
            <h2 className="text-sm sm:text-lg md:text-xl font-black text-slate-900 tracking-tight">
              Explore Products
            </h2>
          </div>

          <Link
            to="/products"
            className="inline-flex items-center gap-1 text-[10.5px] sm:text-xs font-bold text-[#0f8a48] hover:text-[#0c723b] hover:underline"
          >
            <span>View Full Catalog</span>
            <ChevronRight className="w-3 h-3" />
          </Link>
        </div>

        {/* Dynamic Category Filter Tabs from Real Database Products */}
        <div className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
          {['All', ...dynamicCategories].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCatalogTab(cat)}
              className={`px-2.5 py-0.5 rounded-full text-[10.5px] sm:text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                activeCatalogTab === cat
                  ? 'bg-[#0f8a48] text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Product Cards Grid:
            3 per row on mobile, showing up to 6 products per category */}
        {loading ? (
          <div className="grid grid-cols-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-1.5 sm:gap-3">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-44 sm:h-48 bg-slate-100 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="p-6 text-center bg-white rounded-xl border border-slate-200 text-xs text-slate-500">
            No products match the selected category.
          </div>
        ) : (
          <div className={gridColsClass}>
            {filteredProducts.slice(0, 6).map(renderProductCard)}
          </div>
        )}

        <div className="pt-2 text-center">
          <Link
            to={
              activeCatalogTab !== 'All'
                ? `/products?category=${encodeURIComponent(activeCatalogTab)}`
                : '/products'
            }
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#081e36] hover:bg-[#0c2a5e] text-white font-bold text-xs sm:text-sm shadow-md transition-all active:scale-95"
          >
            <span>
              {activeCatalogTab !== 'All'
                ? `View More in ${activeCatalogTab}`
                : 'View More Products'}
            </span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </section>

      {/* 8. Real Customer Product Reviews from Database */}
      {dbReviews.length > 0 && (
        <section className="space-y-3 pt-3 border-t border-slate-200">
          <div className="text-center space-y-1 max-w-xl mx-auto">
            <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[9.5px] sm:text-xs font-black uppercase tracking-wider">
              <Star className="w-3 h-3 text-amber-500 fill-amber-400" />
              <span>Customer Product Reviews ({dbReviews.length})</span>
            </div>
          </div>

          <div className="relative">
            {dbReviews.length > 1 && (
              <div className="flex items-center justify-between mb-2 px-1">
                <span className="text-[9.5px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Review {(testimonialIndex % dbReviews.length) + 1} of {dbReviews.length}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() =>
                      setTestimonialIndex((prev) =>
                        prev === 0 ? dbReviews.length - 1 : prev - 1
                      )
                    }
                    className="w-6 h-6 sm:w-8 sm:h-8 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center transition shadow-2xs cursor-pointer"
                    title="Previous"
                  >
                    <ChevronLeft className="w-3 h-3" />
                  </button>
                  <button
                    onClick={() =>
                      setTestimonialIndex((prev) => (prev + 1) % dbReviews.length)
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
              {dbReviews.slice(0, 3).map((_, offset) => {
                const idx = (testimonialIndex + offset) % dbReviews.length;
                const t = dbReviews[idx];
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

    </div>
  );
};

export default Home;
