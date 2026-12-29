import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, useParams } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';
import { PageLoader } from '../components/LoadingScreen';

// Eager load primary landing storefront for instant first paint
import Home from '../pages/Home';

// Route-split secondary, vendor, and admin chunks so initial page load stays tiny & fast
const Products = lazy(() => import('../pages/Products'));
const ProductDetail = lazy(() => import('../pages/ProductDetail'));
const Cart = lazy(() => import('../pages/Cart'));
const Wishlist = lazy(() => import('../pages/Wishlist'));
const Login = lazy(() => import('../pages/Login'));
const Register = lazy(() => import('../pages/Register'));
const VerifyOtp = lazy(() => import('../pages/VerifyOtp'));
const About = lazy(() => import('../pages/About'));
const Contact = lazy(() => import('../pages/Contact'));
const Stores = lazy(() => import('../pages/Stores'));
const StoreDetail = lazy(() => import('../pages/StoreDetail'));
const NotFound = lazy(() => import('../pages/NotFound'));

// Legal Pages
const Terms = lazy(() => import('../pages/legal/Terms'));
const Privacy = lazy(() => import('../pages/legal/Privacy'));
const ReturnRefund = lazy(() => import('../pages/legal/ReturnRefund'));
const Shipping = lazy(() => import('../pages/legal/Shipping'));

// Protected Customer Pages
const Checkout = lazy(() => import('../pages/Checkout'));
const MyOrders = lazy(() => import('../pages/MyOrders'));
const Profile = lazy(() => import('../pages/Profile'));
const OrderTracking = lazy(() => import('../pages/OrderTracking'));

// Vendor Pages
const VendorRegister = lazy(() => import('../pages/VendorRegister'));
const VendorDashboard = lazy(() => import('../pages/vendor/VendorDashboard'));
const VendorProducts = lazy(() => import('../pages/vendor/VendorProducts'));
const VendorOrders = lazy(() => import('../pages/vendor/VendorOrders'));
const VendorOrderDetail = lazy(() => import('../pages/vendor/VendorOrderDetail'));
const VendorWallet = lazy(() => import('../pages/vendor/VendorWallet'));
const VendorPromote = lazy(() => import('../pages/vendor/VendorPromote'));
const VendorStoreProfile = lazy(() => import('../pages/vendor/VendorStoreProfile'));
const VendorBanners = lazy(() => import('../pages/vendor/VendorBanners'));

// Admin Pages
const AdminLogin = lazy(() => import('../pages/admin/AdminLogin'));
const AdminDashboard = lazy(() => import('../pages/admin/AdminDashboard'));
const AdminOrders = lazy(() => import('../pages/admin/AdminOrders'));
const AdminDropshipOrders = lazy(() => import('../pages/admin/AdminDropshipOrders'));
const AdminVendorOrders = lazy(() => import('../pages/admin/AdminVendorOrders'));
const AdminProducts = lazy(() => import('../pages/admin/AdminProducts'));
const AdminProductEdit = lazy(() => import('../pages/admin/AdminProductEdit'));
const AdminProductAnalytics = lazy(() => import('../pages/admin/AdminProductAnalytics'));
const AdminVendorProducts = lazy(() => import('../pages/admin/AdminVendorProducts'));
const AdminPlans = lazy(() => import('../pages/admin/AdminPlans'));
const AdminVendors = lazy(() => import('../pages/admin/AdminVendors'));
const AdminVendorDetail = lazy(() => import('../pages/admin/AdminVendorDetail'));
const AdminSettlements = lazy(() => import('../pages/admin/AdminSettlements'));
const AdminSettings = lazy(() => import('../pages/admin/AdminSettings'));
const AdminCoupons = lazy(() => import('../pages/admin/AdminCoupons'));
const AdminBanners = lazy(() => import('../pages/admin/AdminBanners'));

const AdminMerchantDetailRedirect = () => {
  const { id } = useParams();
  return <Navigate to={`/admin/vendors/${id}`} replace />;
};

const AppRoutes = () => {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
      {/* Public Pages */}
      <Route path="/" element={<Home />} />
      <Route path="/products" element={<Products />} />
      <Route path="/products/:id" element={<ProductDetail />} />
      <Route path="/stores" element={<Stores />} />
      <Route path="/stores/:id" element={<StoreDetail />} />
      <Route path="/store/:id" element={<StoreDetail />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/verify-otp" element={<VerifyOtp />} />
      <Route path="/about" element={<About />} />
      <Route path="/contact" element={<Contact />} />

      {/* Legal & Compliance Pages */}
      <Route path="/terms" element={<Terms />} />
      <Route path="/privacy-policy" element={<Privacy />} />
      <Route path="/return-refund" element={<ReturnRefund />} />
      <Route path="/shipping-policy" element={<Shipping />} />

      {/* Protected Customer Routes (Requires Login) */}
      <Route
        path="/cart"
        element={
          <ProtectedRoute allowedRoles={['customer', 'vendor', 'admin']}>
            <Cart />
          </ProtectedRoute>
        }
      />
      <Route
        path="/wishlist"
        element={
          <ProtectedRoute allowedRoles={['customer', 'vendor', 'admin']}>
            <Wishlist />
          </ProtectedRoute>
        }
      />

      {/* Protected Customer Routes */}
      <Route
        path="/checkout"
        element={
          <ProtectedRoute allowedRoles={['customer', 'vendor', 'admin']}>
            <Checkout />
          </ProtectedRoute>
        }
      />
      {/* Customer Portal & Profile */}
      <Route
        path="/profile"
        element={
          <ProtectedRoute allowedRoles={['customer', 'vendor', 'admin']}>
            <Profile />
          </ProtectedRoute>
        }
      />

      {/* Customer Orders */}
      <Route
        path="/orders"
        element={
          <ProtectedRoute allowedRoles={['customer', 'vendor', 'admin']}>
            <MyOrders />
          </ProtectedRoute>
        }
      />

      {/* Live Order Tracking */}
      <Route path="/track-order" element={<OrderTracking />} />
      <Route path="/order/:id" element={<OrderTracking />} />

      {/* Vendor Store Onboarding (Any signed in user can apply) */}
      <Route
        path="/vendor/register"
        element={
          <ProtectedRoute allowedRoles={['customer', 'vendor', 'admin']}>
            <VendorRegister />
          </ProtectedRoute>
        }
      />

      {/* Protected Vendor Routes */}
      <Route
        path="/vendor/dashboard"
        element={
          <ProtectedRoute allowedRoles={['vendor', 'admin']}>
            <VendorDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/vendor/products"
        element={
          <ProtectedRoute allowedRoles={['vendor', 'admin']}>
            <VendorProducts />
          </ProtectedRoute>
        }
      />
      <Route
        path="/vendor/orders"
        element={
          <ProtectedRoute allowedRoles={['vendor', 'admin']}>
            <VendorOrders />
          </ProtectedRoute>
        }
      />
      <Route
        path="/vendor/orders/:id"
        element={
          <ProtectedRoute allowedRoles={['vendor', 'admin']}>
            <VendorOrderDetail />
          </ProtectedRoute>
        }
      />
      <Route
        path="/vendor/wallet"
        element={
          <ProtectedRoute allowedRoles={['vendor', 'admin']}>
            <VendorWallet />
          </ProtectedRoute>
        }
      />
      <Route
        path="/vendor/promote"
        element={
          <ProtectedRoute allowedRoles={['vendor', 'admin']}>
            <VendorPromote />
          </ProtectedRoute>
        }
      />
      <Route
        path="/vendor/profile"
        element={
          <ProtectedRoute allowedRoles={['vendor', 'admin']}>
            <VendorStoreProfile />
          </ProtectedRoute>
        }
      />
      <Route
        path="/vendor/banners"
        element={
          <ProtectedRoute allowedRoles={['vendor', 'admin']}>
            <VendorBanners />
          </ProtectedRoute>
        }
      />

      {/* Admin Authentication */}
      <Route path="/admin/login" element={<AdminLogin />} />

      {/* Protected Admin Routes */}
      <Route
        path="/admin/dashboard"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/vendors"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminVendors />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/vendors/:id"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminVendorDetail />
          </ProtectedRoute>
        }
      />
      {/* Compatibility aliases for legacy notification links */}
      <Route
        path="/admin/merchants"
        element={<Navigate to="/admin/vendors" replace />}
      />
      <Route
        path="/admin/merchants/:id"
        element={<AdminMerchantDetailRedirect />}
      />
      {/* Admin Orders - Unified master view */}
      <Route
        path="/admin/orders"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminOrders />
          </ProtectedRoute>
        }
      />
      {/* Admin Dropship Fulfillment - Separate dedicated page */}
      <Route
        path="/admin/dropshipping"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminDropshipOrders />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/dropship-orders"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminDropshipOrders />
          </ProtectedRoute>
        }
      />
      {/* Admin Vendor Marketplace Orders - Separate dedicated page */}
      <Route
        path="/admin/vendor-orders"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminVendorOrders />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/products"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminProducts />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/products/edit/:id"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminProductEdit />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/products/analytics/:id"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminProductAnalytics />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/vendor-products"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminVendorProducts />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/plans"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminPlans />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/coupons"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminCoupons />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/settlements"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminSettlements />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/referral-analytics"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminSettlements initialSection="referrals" />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/settings"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminSettings />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/banners"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AdminBanners />
          </ProtectedRoute>
        }
      />

      {/* 404 Catch-All Route */}
      <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
};

export default AppRoutes;
