import React from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, Heart, Star, Store } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { getS3ViewUrl } from '../utils/s3File';

const ProductCard = ({ product, showVendorBadge = true, mobileCols = 4 }) => {
  const { addToCart, toggleWishlist, isInWishlist } = useCart();
  const { showToast } = useToast();

  const price = Number(product.price || 0);
  const discountPrice = Number(product.discountPrice || 0);
  const hasDiscount = discountPrice > 0 && discountPrice < price;
  const displayPrice = hasDiscount ? discountPrice : price;
  const discountPercent = hasDiscount
    ? Math.round(((price - discountPrice) / price) * 100)
    : product.discountPercent || 0;

  const inWishlist = isInWishlist(product._id);

  const rawImageSrc =
    product.images && product.images.length > 0 && product.images[0]
      ? product.images[0]
      : product.image || '/logo.png';
  const imageSrc = getS3ViewUrl(rawImageSrc) || '/logo.png';

  const vendorName =
    product.vendorName ||
    product.store?.storeName ||
    product.vendor?.store?.storeName ||
    product.vendor?.name ||
    '';
  const stockCount = Number(product.stock ?? 0);
  const ratingValue = Number(product.rating || 0);
  const reviewCount = Number(product.numReviews || product.reviews?.length || 0);

  const handleAddToCart = (e) => {
    e.preventDefault();
    e.stopPropagation();
    // addToCart in CartContext already handles feedback toast notifications
    addToCart(product, 1);
  };

  const handleToggleWishlist = (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggleWishlist(product);
  };

  return (
    <div className="bg-white rounded-xl sm:rounded-2xl shadow-xs hover:shadow-lg transition-all duration-200 overflow-hidden flex flex-col justify-between group relative select-none">
      {/* Product Image: 4/3 edge-to-edge display with zero wasted spacing */}
      <div className="w-full aspect-[4/3] overflow-hidden bg-slate-100 relative">
        <Link to={`/products/${product._id}`} className="w-full h-full block">
          <img
            src={imageSrc}
            alt={product.title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            loading="lazy"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = '/logo.png';
            }}
          />
        </Link>

        {discountPercent > 0 && (
          <span className="absolute top-1.5 left-1.5 bg-[#e11d48] text-white text-[7.5px] sm:text-[9px] font-black px-1.5 py-0.5 rounded leading-none shadow-xs">
            {discountPercent}% OFF
          </span>
        )}

        <button
          type="button"
          onClick={handleToggleWishlist}
          className="absolute top-1.5 right-1.5 w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-white/90 backdrop-blur-xs shadow-xs flex items-center justify-center text-slate-500 hover:text-rose-500 transition cursor-pointer"
          aria-label="Wishlist"
        >
          <Heart className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${inWishlist ? 'fill-rose-600 text-rose-600' : ''}`} />
        </button>
      </div>

      {/* Product Information */}
      <div className="p-2 sm:p-2.5 flex-1 flex flex-col justify-between gap-1 text-left">
        <div className="space-y-0.5 flex-1 flex flex-col justify-between">
          {showVendorBadge && vendorName && (
            <div className="flex items-center gap-1 text-[8px] sm:text-[9px] font-bold text-slate-400 truncate">
              <Store className="w-2.5 h-2.5 text-slate-400 flex-shrink-0" />
              <span className="truncate">{vendorName}</span>
            </div>
          )}

          <Link
            to={`/products/${product._id}`}
            className="text-[10.5px] sm:text-xs md:text-sm font-semibold text-slate-800 hover:text-[#0f8a48] line-clamp-2 transition block leading-snug h-[28px] sm:h-[34px] overflow-hidden"
            title={product.title}
          >
            {product.title}
          </Link>

          {/* Pricing & Rating Row */}
          <div className="flex items-center justify-between gap-0.5 pt-0.5 leading-none">
            <div className="flex items-baseline gap-1">
              <span className="text-xs sm:text-sm md:text-base font-extrabold text-slate-900 leading-none">
                ₹{displayPrice.toLocaleString('en-IN')}
              </span>
              {hasDiscount && (
                <span className="text-[8px] sm:text-[10px] text-slate-400 line-through font-medium hidden xs:inline">
                  ₹{price.toLocaleString('en-IN')}
                </span>
              )}
            </div>
            {ratingValue > 0 && (
              <span className="inline-flex items-center gap-0.5 bg-[#0f8a48] text-white text-[7.5px] sm:text-[9.5px] font-bold px-1 py-0.5 rounded flex-shrink-0 leading-none">
                <span>★</span>
                <span>{ratingValue}</span>
                {reviewCount > 0 && <span className="hidden sm:inline">({reviewCount})</span>}
              </span>
            )}
          </div>

          {/* Stock & Category from Database */}
          <div className="flex items-center justify-between text-[7.5px] sm:text-[9.5px] pt-0.5 leading-none gap-1">
            <span
              className={`font-bold px-1 py-0.5 rounded ${
                stockCount > 0 ? 'text-emerald-700 bg-emerald-50' : 'text-rose-700 bg-rose-50'
              }`}
            >
              {stockCount > 0 ? `In Stock (${stockCount})` : 'Out of Stock'}
            </span>
            {product.category && (
              <span className="text-slate-400 truncate max-w-[45%] hidden sm:inline">
                {product.category}
              </span>
            )}
          </div>
        </div>

        {/* Add to Cart Button */}
        <button
          type="button"
          onClick={handleAddToCart}
          disabled={product.stock === 0}
          className={`w-full h-8 sm:h-9 rounded-lg font-bold flex items-center justify-center gap-1.5 transition cursor-pointer shadow-2xs ${
            product.stock === 0
              ? 'bg-slate-100 text-slate-400 cursor-not-allowed text-xs'
              : 'bg-[#0f8a48] hover:bg-[#0c723b] text-white active:scale-95 text-xs sm:text-sm'
          }`}
        >
          <ShoppingCart className="w-3.5 h-3.5 flex-shrink-0" />
          <span>{product.stock === 0 ? 'Out of Stock' : 'Add to Cart'}</span>
        </button>
      </div>
    </div>
  );
};

export default ProductCard;
