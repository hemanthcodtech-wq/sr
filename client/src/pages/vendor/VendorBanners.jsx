import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Image as ImageIcon,
  Plus,
  Trash2,
  Edit3,
  Eye,
  UploadCloud,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Layers,
  RefreshCw,
  Check,
  X,
  Link2,
  Camera,
  Loader2,
} from 'lucide-react';
import VendorLayout from '../../components/vendor/VendorLayout';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { getS3ViewUrl } from '../../utils/s3File';
import { getStorePath } from '../../utils/storeSlug';

const VendorBanners = () => {
  const { user, updateUserData, refreshUser } = useAuth();
  const { success, error, info } = useToast();
  const [banners, setBanners] = useState([]);
  const [store, setStore] = useState(null);
  const [loading, setLoading] = useState(true);
  const [previewSlideIndex, setPreviewSlideIndex] = useState(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingBanner, setEditingBanner] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadingHeaderField, setUploadingHeaderField] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const fileInputRef = useRef(null);
  const storeBannerInputRef = useRef(null);
  const storeLogoInputRef = useRef(null);

  const [formData, setFormData] = useState({
    title: '',
    subtitle: '',
    link: '#store-products',
    order: 0,
    isActive: true,
    theme: 'gold',
  });

  useEffect(() => {
    fetchVendorBanners();
  }, []);

  const fetchVendorBanners = async () => {
    try {
      setLoading(true);
      const res = await api.get('/banners/vendor/mine');
      if (res.data?.success) {
        setBanners(res.data.banners || []);
        setStore(res.data.store || null);
      }
    } catch (err) {
      error('Could not load store carousel banners');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      info('Please select a valid image file (PNG, JPG, WEBP)');
      return;
    }
    setSelectedFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
  };

  const handleOpenAddModal = () => {
    setEditingBanner(null);
    setSelectedFile(null);
    setImagePreviewUrl('');
    setFormData({
      title: '',
      subtitle: '',
      link: '#store-products',
      order: banners.length,
      isActive: true,
      theme: 'gold',
    });
    setModalOpen(true);
  };

  const handleOpenEditModal = (banner) => {
    setEditingBanner(banner);
    setSelectedFile(null);
    setImagePreviewUrl(getS3ViewUrl(banner.imageUrl, banner.s3Key));
    setFormData({
      title: banner.title || '',
      subtitle: banner.subtitle || '',
      link: banner.link || '#store-products',
      order: banner.order || 0,
      isActive: banner.isActive !== false,
      theme: banner.theme || 'gold',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!editingBanner && !selectedFile && !imagePreviewUrl) {
      info('Please select a banner image to upload to AWS S3');
      return;
    }

    try {
      setUploading(true);
      const formPayload = new FormData();
      if (selectedFile) {
        formPayload.append('image', selectedFile);
      }
      formPayload.append('title', formData.title);
      formPayload.append('subtitle', formData.subtitle);
      formPayload.append('link', formData.link || '#store-products');
      formPayload.append('order', String(formData.order || 0));
      formPayload.append('isActive', String(formData.isActive));
      formPayload.append('theme', formData.theme || 'gold');

      if (editingBanner) {
        const res = await api.put(`/banners/vendor/${editingBanner._id}`, formPayload, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        if (res.data?.success) {
          success('Store carousel banner updated!');
          setModalOpen(false);
          fetchVendorBanners();
        }
      } else {
        const res = await api.post('/banners/vendor', formPayload, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        if (res.data?.success) {
          success('Store carousel banner uploaded to AWS S3!');
          setModalOpen(false);
          fetchVendorBanners();
        }
      }
    } catch (err) {
      error(err.response?.data?.message || 'Failed to upload store banner');
    } finally {
      setUploading(false);
    }
  };

  const handleToggleActive = async (banner) => {
    try {
      const res = await api.patch(`/banners/vendor/${banner._id}/toggle`);
      if (res.data?.success) {
        setBanners((prev) =>
          prev.map((b) => (b._id === banner._id ? { ...b, isActive: !b.isActive } : b))
        );
        success(res.data.message);
      }
    } catch {
      error('Failed to update banner visibility');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this banner slide from your store carousel?')) return;
    try {
      const res = await api.delete(`/banners/vendor/${id}`);
      if (res.data?.success) {
        setBanners((prev) => prev.filter((b) => b._id !== id));
        success('Banner slide deleted');
      }
    } catch {
      error('Failed to delete banner');
    }
  };

  const handleStoreBrandingUpload = async (file, type) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      info('Please select a valid image file (PNG, JPG, WEBP)');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      error('Image size must be less than 8MB');
      return;
    }

    try {
      setUploadingHeaderField(type);
      const data = new FormData();
      data.append('folder', 'store_branding');
      data.append('file', file);

      let uploadedUrl = '';
      try {
        const upRes = await api.post('/files/upload', data);
        uploadedUrl = upRes.data?.viewUrl || upRes.data?.url || '';
      } catch {
        const fallbackData = new FormData();
        fallbackData.append('image', file);
        const fbRes = await api.post('/products/upload-image', fallbackData);
        uploadedUrl = fbRes.data?.url || '';
      }

      if (!uploadedUrl) {
        error(`Failed to upload store ${type}`);
        return;
      }

      const saveRes = await api.put('/vendors/my-store', { [type]: uploadedUrl });
      if (saveRes.data?.success && saveRes.data?.store) {
        const savedStore = saveRes.data.store;
        setStore((prev) => ({ ...(prev || {}), ...savedStore }));
        if (user) {
          updateUserData({ ...user, store: savedStore });
        }
        window.dispatchEvent(new CustomEvent('store-updated', { detail: savedStore }));
        refreshUser?.();
        success(`${type === 'banner' ? 'Store Header Banner' : 'Store Logo'} updated & live on your storefront!`);
      } else {
        error(`Failed to save store ${type} to database`);
      }
    } catch (err) {
      error(err.response?.data?.message || `Failed to update store ${type}`);
    } finally {
      setUploadingHeaderField('');
    }
  };

  const activeBanners = banners.filter((b) => b.isActive);

  return (
    <VendorLayout
      title="Store Hero Carousel Banners"
      subtitle="Upload custom promotional banner slides for your own storefront carousel scroller (hosted on AWS S3)"
      actions={
        <div className="flex items-center gap-2">
          {store && (
            <Link
              to={getStorePath(store)}
              target="_blank"
              className="px-3.5 py-2 rounded-2xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 font-bold text-xs flex items-center gap-1.5 shadow-2xs transition"
            >
              <span>View Storefront</span>
              <ExternalLink className="w-3.5 h-3.5 text-blue-600" />
            </Link>
          )}
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="px-4 py-2 rounded-2xl bg-[#0c2a5e] hover:bg-[#153e85] text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer transition"
          >
            <Plus className="w-4 h-4 text-amber-300" />
            <span>Add Banner Slide</span>
          </button>
        </div>
      }
    >
      <div className="space-y-6 pb-12 font-sans">
        {/* Store Header Banner & Logo Card (Updates the top store card directly) */}
        {store && (
          <div className="bg-white rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-black text-slate-900">
                  Store Header Card Banner &amp; Logo
                </h2>
                <p className="text-xs text-slate-500">
                  Shown behind your store name at the top of your public store page
                </p>
                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                    Banner Preferred: 1200×400 px (3:1 Wide) · Max 8MB
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200">
                    Logo Preferred: 512×512 px (1:1 Square) · Max 8MB
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => storeBannerInputRef.current?.click()}
                  disabled={Boolean(uploadingHeaderField)}
                  className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer disabled:opacity-60"
                >
                  {uploadingHeaderField === 'banner' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                  <span>{uploadingHeaderField === 'banner' ? 'Uploading...' : 'Change Store Banner'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => storeLogoInputRef.current?.click()}
                  disabled={Boolean(uploadingHeaderField)}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer disabled:opacity-60"
                >
                  {uploadingHeaderField === 'logo' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <UploadCloud className="w-3.5 h-3.5" />
                  )}
                  <span>{uploadingHeaderField === 'logo' ? 'Uploading...' : 'Change Logo'}</span>
                </button>
              </div>
            </div>

            <input
              ref={storeBannerInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) handleStoreBrandingUpload(file, 'banner');
              }}
            />
            <input
              ref={storeLogoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) handleStoreBrandingUpload(file, 'logo');
              }}
            />

            <div className="relative rounded-2xl overflow-hidden bg-slate-900 min-h-[140px] sm:min-h-[170px] flex items-end p-4 sm:p-5 text-white border border-slate-200">
              <img
                src={
                  getS3ViewUrl(store.banner) ||
                  'https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1600&auto=format&fit=crop&q=80'
                }
                alt={store.storeName}
                className="absolute inset-0 w-full h-full object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-slate-950/20" />
              <div className="relative z-10 flex items-center gap-3.5">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-white p-1 shadow-lg overflow-hidden shrink-0">
                  <img
                    src={getS3ViewUrl(store.logo) || '/logo.png'}
                    alt={store.storeName}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = '/logo.png';
                    }}
                    className="w-full h-full object-cover rounded-lg"
                  />
                </div>
                <div>
                  <h3 className="text-base sm:text-xl font-black text-white">{store.storeName}</h3>
                  <p className="text-[11px] text-slate-200">{store.category || 'General Store'}</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Live Store Carousel Preview */}
        {activeBanners.length > 0 && (
          <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                <span className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Live Storefront Carousel Preview ({Math.min(previewSlideIndex, activeBanners.length - 1) + 1} of {activeBanners.length})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPreviewSlideIndex((prev) =>
                      prev === 0 ? activeBanners.length - 1 : prev - 1
                    )
                  }
                  className="w-8 h-8 rounded-full border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-600 transition cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPreviewSlideIndex((prev) => (prev + 1) % activeBanners.length)
                  }
                  className="w-8 h-8 rounded-full border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-600 transition cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {(() => {
              const currentSlide =
                activeBanners[previewSlideIndex] || activeBanners[0];
              if (!currentSlide) return null;
              return (
                <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-950 aspect-[21/9] sm:aspect-[24/8] max-h-[340px] shadow-sm flex items-center">
                  <img
                    src={getS3ViewUrl(currentSlide.imageUrl, currentSlide.s3Key)}
                    alt={currentSlide.title || 'Store Banner'}
                    className="absolute inset-0 w-full h-full object-cover object-center"
                  />
                  {(currentSlide.title || currentSlide.subtitle) && (
                    <>
                      <div className="absolute inset-0 bg-gradient-to-r from-slate-950/75 via-slate-950/35 to-transparent" />
                      <div className="relative z-10 p-6 sm:p-10 max-w-xl text-white space-y-1.5">
                        {currentSlide.title && (
                          <h2 className="text-xl sm:text-3xl font-black tracking-tight leading-tight">
                            {currentSlide.title}
                          </h2>
                        )}
                        {currentSlide.subtitle && (
                          <p className="text-xs sm:text-sm text-slate-200 font-medium line-clamp-2">
                            {currentSlide.subtitle}
                          </p>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })()}
          </div>
        )}

        {/* Banner Slides List */}
        {loading ? (
          <div className="p-12 text-center bg-white rounded-3xl border border-slate-200 space-y-3">
            <RefreshCw className="w-8 h-8 text-blue-600 animate-spin mx-auto" />
            <p className="text-xs font-bold text-slate-500">Loading your store carousel banners...</p>
          </div>
        ) : banners.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-3xl border border-dashed border-slate-300 space-y-4">
            <div className="w-16 h-16 rounded-3xl bg-blue-50 text-[#0c2a5e] flex items-center justify-center mx-auto">
              <UploadCloud className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-black text-slate-900">No Store Carousel Banners Yet</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Upload your own promotional banners to display an interactive Hero Carousel scroller on your public store page just like the homepage!
              </p>
            </div>
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0c2a5e] hover:bg-[#153e85] text-white font-bold text-xs shadow-md transition cursor-pointer"
            >
              <Plus className="w-4 h-4 text-amber-300" />
              <span>Upload First Store Banner</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {banners.map((banner, idx) => (
              <div
                key={banner._id}
                className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-2xs hover:shadow-md transition flex flex-col justify-between"
              >
                <div>
                  <div className="relative aspect-[16/9] w-full bg-slate-900 overflow-hidden">
                    <img
                      src={getS3ViewUrl(banner.imageUrl, banner.s3Key)}
                      alt={banner.title || 'Store Slide'}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-3 left-3">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${
                          banner.isActive ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {banner.isActive ? 'Active on Store' : 'Hidden'}
                      </span>
                    </div>
                    <div className="absolute top-3 right-3">
                      <span className="px-2 py-0.5 rounded-md bg-black/60 text-white text-[10px] font-mono font-bold">
                        #{banner.order ?? idx}
                      </span>
                    </div>
                  </div>

                  <div className="p-4 space-y-1.5">
                    <h4 className="font-black text-sm text-slate-900 truncate">
                      {banner.title || '(Clean Image Slide)'}
                    </h4>
                    {banner.subtitle && (
                      <p className="text-xs text-slate-500 line-clamp-2">{banner.subtitle}</p>
                    )}
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono truncate">
                      <Link2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{banner.link || '#store-products'}</span>
                    </div>
                  </div>
                </div>

                <div className="px-4 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(banner)}
                    className="font-bold text-slate-700 hover:text-[#0c2a5e] cursor-pointer flex items-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{banner.isActive ? 'Hide' : 'Show'}</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleOpenEditModal(banner)}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(banner._id)}
                      className="p-1.5 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-600 cursor-pointer"
                      title="Delete Slide"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add / Edit Store Banner Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-lg w-full p-6 space-y-4 text-xs max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#0c2a5e] flex items-center justify-center">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    {editingBanner ? 'Edit Store Banner Slide' : 'Upload Store Carousel Banner'}
                  </h3>
                  <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md inline-block mt-1">
                    Preferred: 1200×400 px or 1920×720 px · Ratio 3:1 / 21:9 · Max 8MB
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Image Upload Preview */}
            <div className="space-y-2">
              <label className="font-bold text-slate-700 block">Banner Artwork (AWS S3) *</label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              {imagePreviewUrl ? (
                <div className="relative aspect-[16/7] rounded-2xl overflow-hidden border border-slate-200 bg-slate-900">
                  <img src={imagePreviewUrl} alt="Preview" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="absolute bottom-2.5 right-2.5 px-3 py-1.5 rounded-xl bg-white/95 text-slate-800 font-bold text-xs shadow-md cursor-pointer"
                  >
                    Replace Image
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-10 rounded-2xl border-2 border-dashed border-slate-300 hover:border-[#0c2a5e] bg-slate-50 flex flex-col items-center justify-center gap-2 text-slate-500 cursor-pointer transition"
                >
                  <UploadCloud className="w-8 h-8 text-[#0c2a5e]" />
                  <span className="font-bold text-slate-700">Click to select banner image</span>
                  <span className="text-[11px] font-semibold text-slate-500">
                    Preferred: 1200×400 px (3:1 Wide Ratio) · PNG, JPG, WEBP (Max 8MB)
                  </span>
                </button>
              )}
            </div>

            <div className="space-y-1">
              <label className="font-bold text-slate-700 block">Optional Overlay Title</label>
              <input
                type="text"
                placeholder="Leave blank for pure artwork banner"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
              />
            </div>

            <div className="space-y-1">
              <label className="font-bold text-slate-700 block">Optional Subtitle</label>
              <input
                type="text"
                placeholder="Optional short tagline"
                value={formData.subtitle}
                onChange={(e) => setFormData({ ...formData, subtitle: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-bold text-slate-700 block">Click Destination Link</label>
                <input
                  type="text"
                  placeholder="#store-products"
                  value={formData.link}
                  onChange={(e) => setFormData({ ...formData, link: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-700 block">Slide Order</label>
                <input
                  type="number"
                  value={formData.order}
                  onChange={(e) => setFormData({ ...formData, order: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.isActive}
                onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                className="w-4 h-4 accent-[#0c2a5e]"
              />
              <span>Show this banner on my public store carousel</span>
            </label>

            <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploading}
                className="flex-1 py-2.5 rounded-xl bg-[#0c2a5e] hover:bg-[#153e85] text-white font-bold cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>{uploading ? 'Uploading to S3...' : editingBanner ? 'Update Banner' : 'Publish Banner'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </VendorLayout>
  );
};

export default VendorBanners;
