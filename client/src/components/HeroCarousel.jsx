import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  ArrowRight,
  Flame,
  Zap,
  Sparkles,
  Store,
  Tag,
  CheckCircle2,
} from 'lucide-react';
import api from '../services/api';
import { getS3ViewUrl } from '../utils/s3File';

const defaultBannerSlides = [
  {
    id: 'default_1',
    isDefault: true,
    badge: "FESTIVE MEGA OFFER",
    titlePrefix: "Happy",
    titleMain: "Dhanteras & Diwali",
    titleAccent: "SPECIAL OFFER",
    discountBadge: "Up to 50% OFF",
    subText: "On Selected Festive Collections & Direct Factory Vendors",
    ctaText: "SHOP NOW",
    ctaLink: "/products?category=Fashion",
    bgGradient: "from-[#fff7ed] via-[#fef3c7] to-[#fffbeb]",
    borderCol: "border-amber-300",
    theme: "gold",
    models: [
      {
        name: "Banarasi Silk Saree",
        img: "https://images.unsplash.com/photo-1610030469983-98e550d6193c?w=600&auto=format&fit=crop&q=80",
        tag: "Silk Saree",
      },
      {
        name: "Designer Embroidered Kurti",
        img: "https://images.unsplash.com/photo-1583391733956-3750e0ff4e8b?w=600&auto=format&fit=crop&q=80",
        tag: "Kurti",
      },
      {
        name: "Bridal Festive Wear",
        img: "https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?w=600&auto=format&fit=crop&q=80",
        tag: "Festive",
      },
    ],
  },
  {
    id: 'default_2',
    isDefault: true,
    badge: "DIRECT FACTORY DEALS",
    titlePrefix: "Shop From",
    titleMain: "Verified Vendors",
    titleAccent: "MEGA ELECTRONICS SALE",
    discountBadge: "Flat 40% OFF",
    subText: "Mobiles, Smart Watches & High-Speed Gadgets",
    ctaText: "EXPLORE DEALS",
    ctaLink: "/products?category=Electronics",
    bgGradient: "from-[#eff6ff] via-[#e0f2fe] to-[#f0fdf4]",
    borderCol: "border-blue-300",
    theme: "blue",
    models: [
      {
        name: "Smartphones & 5G",
        img: "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=600&auto=format&fit=crop&q=80",
        tag: "5G Mobiles",
      },
      {
        name: "Noise Cancelling Audio",
        img: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600&auto=format&fit=crop&q=80",
        tag: "Audio",
      },
      {
        name: "Smart Watches",
        img: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600&auto=format&fit=crop&q=80",
        tag: "Wearables",
      },
    ],
  },
];

const HeroCarousel = ({ endpoint = '/banners', compact = false }) => {
  const [activeSlides, setActiveSlides] = useState([]);
  const [current, setCurrent] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [touchStartX, setTouchStartX] = useState(null);

  // Fetch active custom banners strictly from database (platform home or specific vendor store)
  useEffect(() => {
    if (!endpoint) {
      setActiveSlides([]);
      return;
    }
    let mounted = true;
    const fetchBanners = async () => {
      try {
        const res = await api.get(endpoint);
        if (!mounted) return;
        if (res.data?.success && res.data.banners?.length > 0) {
          const mappedBanners = res.data.banners.map((b) => ({
            id: b._id,
            isCustom: true,
            imageUrl: getS3ViewUrl(b.imageUrl, b.s3Key),
            rawImageUrl: b.imageUrl || '',
            s3Key: b.s3Key || '',
            title: b.title,
            subtitle: b.subtitle,
            ctaLink: b.link || '/products',
            theme: b.theme || 'gold',
          }));
          setActiveSlides(mappedBanners);
          setCurrent(0);
        } else {
          setActiveSlides([]);
        }
      } catch (err) {
        if (!mounted) return;
        console.warn('Could not load database banners:', err.message);
        setActiveSlides([]);
      }
    };
    fetchBanners();
    return () => {
      mounted = false;
    };
  }, [endpoint]);

  // Auto-advance slides every 6 seconds unless hovered
  useEffect(() => {
    if (isPaused || activeSlides.length <= 1) return;
    const interval = setInterval(() => {
      setCurrent((prev) => (prev + 1) % activeSlides.length);
    }, 6000);
    return () => clearInterval(interval);
  }, [isPaused, activeSlides.length]);

  if (activeSlides.length === 0) return null;

  const slide = activeSlides[current] || activeSlides[0];

  return (
    <div className="w-full select-none">
      {/* Main Banner Hero Slider (Full width banner) */}
      <div
        className="w-full relative rounded-xl sm:rounded-3xl overflow-hidden border border-amber-200/90 shadow-sm group flex flex-col justify-between"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        onTouchStart={(e) => {
          setIsPaused(true);
          setTouchStartX(e.touches?.[0]?.clientX ?? null);
        }}
        onTouchEnd={(e) => {
          const endX = e.changedTouches?.[0]?.clientX ?? null;
          if (touchStartX !== null && endX !== null && activeSlides.length > 1) {
            const diff = touchStartX - endX;
            if (Math.abs(diff) > 40) {
              setCurrent((prev) =>
                diff > 0
                  ? (prev + 1) % activeSlides.length
                  : prev === 0
                  ? activeSlides.length - 1
                  : prev - 1
              );
            }
          }
          setTouchStartX(null);
          setIsPaused(false);
        }}
      >
        {/* If Custom S3 Banner Uploaded by Admin / Vendor */}
        {slide?.isCustom ? (
          <div
            className={`relative w-full flex items-center overflow-hidden bg-slate-950 ${
              compact
                ? 'min-h-[155px] sm:min-h-[215px] md:min-h-[260px] lg:min-h-[300px]'
                : 'min-h-[165px] sm:min-h-[240px] md:min-h-[310px] lg:min-h-[360px] xl:min-h-[400px]'
            }`}
          >
            {/* S3 Background Banner Image */}
            <img
              src={slide.imageUrl}
              alt={slide.title || 'Promotional Banner'}
              className="absolute inset-0 w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-700"
              loading="eager"
              onError={(e) => {
                if (
                  !e.currentTarget.dataset.retried &&
                  slide.rawImageUrl &&
                  slide.rawImageUrl !== slide.imageUrl
                ) {
                  e.currentTarget.dataset.retried = '1';
                  e.currentTarget.src = slide.rawImageUrl;
                }
              }}
            />

            {/* Gradient shadow only when title or subtitle text is configured */}
            {(slide.title || slide.subtitle) && (
              <div className="absolute inset-0 bg-gradient-to-r from-slate-950/75 via-slate-950/35 to-transparent pointer-events-none" />
            )}

            {/* Optional Title / Subtitle Overlay (without badge tag or Shop Now button) */}
            {(slide.title || slide.subtitle) && (
              <div className="relative z-10 p-3.5 sm:p-7 md:p-9 max-w-lg text-white space-y-1 sm:space-y-2.5 pointer-events-none">
                {slide.title && (
                  <h2 className="text-sm sm:text-2xl md:text-3xl lg:text-4xl font-black tracking-tight leading-tight drop-shadow-md text-white font-serif line-clamp-1 sm:line-clamp-2">
                    {slide.title}
                  </h2>
                )}

                {slide.subtitle && (
                  <p className="hidden sm:block text-xs sm:text-sm text-slate-200 font-medium line-clamp-2 drop-shadow-xs max-w-md">
                    {slide.subtitle}
                  </p>
                )}
              </div>
            )}

            {/* Clickable banner overlay */}
            {String(slide.ctaLink || '').startsWith('#') ? (
              <a
                href={slide.ctaLink}
                className="absolute inset-0 z-10"
                aria-label={slide.title || 'View Promotion'}
              />
            ) : (
              <Link
                to={slide.ctaLink}
                className="absolute inset-0 z-10"
                aria-label={slide.title || 'View Promotion'}
              />
            )}
          </div>
        ) : (
          /* Default Fallback Festive Banner */
          <div
            className={`relative w-full min-h-[165px] sm:min-h-[240px] md:min-h-[310px] lg:min-h-[360px] xl:min-h-[400px] bg-gradient-to-r ${slide.bgGradient} p-3 sm:p-6 md:p-8 flex items-center justify-between overflow-hidden transition-all duration-700`}
          >
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-amber-200/40 via-transparent to-transparent pointer-events-none" />

            {/* Left Side Cutout (Desktop/Tablet only) */}
            <div className="hidden sm:flex items-end gap-1.5 z-10 flex-shrink-0 w-28 md:w-40 lg:w-44 h-full">
              <div className="relative w-full h-40 md:h-56 rounded-2xl overflow-hidden shadow-md border-2 border-amber-300/80 transform -rotate-2 hover:rotate-0 transition duration-300">
                <img
                  src={slide.models?.[0]?.img}
                  alt={slide.models?.[0]?.name}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            {/* Center Content */}
            <div className="relative z-10 flex-1 max-w-sm sm:max-w-md mx-auto text-center px-1 sm:px-4 py-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/90 border border-amber-300 shadow-2xs mb-1">
                <img src="/logo.png" alt="Brand Logo" className="h-4 sm:h-5 w-auto object-contain" />
                <span className="text-[9px] sm:text-xs font-black tracking-wider text-slate-800 uppercase">
                  MULTI-VENDOR MARKETPLACE
                </span>
              </div>

              <div className="space-y-0.5">
                <span className="hidden sm:block text-xs sm:text-sm font-extrabold text-amber-700 italic font-serif">
                  {slide.titlePrefix}
                </span>
                <h2 className="text-lg sm:text-3xl md:text-4xl font-black text-rose-800 tracking-tight leading-none drop-shadow-xs font-serif">
                  {slide.titleMain}
                </h2>

                <div className="py-0.5">
                  <div className="inline-block px-3 sm:px-5 py-0.5 rounded-md bg-gradient-to-r from-purple-800 via-indigo-900 to-purple-800 text-amber-300 font-black text-[9px] sm:text-xs tracking-wider uppercase shadow-xs border-y border-amber-300">
                    ✦ {slide.titleAccent} ✦
                  </div>
                </div>

                <div className="inline-block">
                  <span className="text-base sm:text-2xl md:text-3xl font-black text-rose-600 drop-shadow-xs tracking-tight">
                    {slide.discountBadge}
                  </span>
                </div>
              </div>

              <div className="pt-1.5">
                <Link
                  to={slide.ctaLink}
                  className="inline-flex items-center gap-1 px-4 sm:px-6 py-1 sm:py-1.5 rounded-full bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-400 hover:from-yellow-400 hover:to-amber-500 text-slate-950 font-black text-[10px] sm:text-xs shadow-md transition-all active:scale-95 border border-amber-500/50"
                >
                  <span>{slide.ctaText}</span>
                  <ChevronRight className="w-3.5 h-3.5 font-black" />
                </Link>
              </div>
            </div>

            {/* Right Side Cutout (Desktop only) */}
            <div className="hidden md:flex items-end gap-2 z-10 flex-shrink-0 w-32 lg:w-40 h-full">
              <div className="relative w-full h-44 md:h-56 rounded-2xl overflow-hidden shadow-md border-2 border-amber-300/80 transform rotate-2 hover:rotate-0 transition duration-300">
                <img
                  src={slide.models?.[1]?.img || slide.models?.[0]?.img}
                  alt={slide.models?.[1]?.name || "Collection"}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        )}

        {/* Carousel Navigation Arrows (Desktop/Tablet only to avoid covering text on mobile) */}
        <button
          onClick={() =>
            setCurrent((prev) => (prev === 0 ? activeSlides.length - 1 : prev - 1))
          }
          className="hidden sm:flex absolute left-2 top-1/2 -translate-y-1/2 w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-black/50 hover:bg-black/70 text-white items-center justify-center transition shadow-md z-20 cursor-pointer"
          aria-label="Previous slide"
        >
          <ChevronLeft className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
        </button>
        <button
          onClick={() => setCurrent((prev) => (prev + 1) % activeSlides.length)}
          className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-black/50 hover:bg-black/70 text-white items-center justify-center transition shadow-md z-20 cursor-pointer"
          aria-label="Next slide"
        >
          <ChevronRight className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
        </button>

        {/* Slide Pagination Dots */}
        <div className="absolute bottom-1.5 sm:bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 z-20">
          {activeSlides.map((_, i) => (
            <button
              key={i}
              onClick={() => setCurrent(i)}
              className={`h-1 sm:h-1.5 rounded-full transition-all cursor-pointer ${
                current === i ? 'w-4 sm:w-6 bg-amber-400 shadow-xs' : 'w-1 sm:w-1.5 bg-white/70 hover:bg-white'
              }`}
              aria-label={`Go to slide ${i + 1}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

export default HeroCarousel;
