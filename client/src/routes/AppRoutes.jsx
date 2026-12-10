import React from 'react';
import { Routes, Route, Navigate, useParams } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';

// Public Pages
import Home from '../pages/Home';
import Products from '../pages/Products';
import ProductDetail from '../pages/ProductDetail';
import Cart from '../pages/Cart';
import Wishlist from '../pages/Wishlist';
import Login from '../pages/Login';
import Register from '../pages/Register';
import VerifyOtp from '../pages/VerifyOtp';
import About from '../pages/About';
import Contact from '../pages/Contact';
import Stores from '../pages/Stores';
import StoreDetail from '../pages/StoreDetail';
import NotFound from '../pages/NotFound';

// Legal Pages
import Terms from '../pages/legal/Terms';
import Privacy from '../pages/legal/Privacy';
import ReturnRefund from '../pages/legal/ReturnRefund';
import Shipping from '../pages/legal/Shipping';

// Protected Customer Pages
import Checkout from '../pages/Checkout';
import MyOrders from '../pages/MyOrders';
import Profile from '../pages/Profile';
import OrderTracking from '../pages/OrderTracking';

// Vendor Pages
import VendorRegister from '../pages/VendorRegister';
import VendorDashboard from '../pages/vendor/VendorDashboard';
import VendorProducts from '../pages/vendor/VendorProducts';
import VendorOrders from '../pages/vendor/VendorOrders';
import VendorOrderDetail from '../pages/vendor/VendorOrderDetail';
import VendorWallet from '../pages/vendor/VendorWallet';
import VendorPromote from '../pages/vendor/VendorPromote';
import VendorStoreProfile from '../pages/vendor/VendorStoreProfile';
import VendorBanners from '../pages/vendor/VendorBanners';

// Admin Pages
import AdminLogin from '../pages/admin/AdminLogin';
import AdminDashboard from '../pages/admin/AdminDashboard';
import AdminOrders from '../pages/admin/AdminOrders';
import AdminDropshipOrders from '../pages/admin/AdminDropshipOrders';
import AdminVendorOrders from '../pages/admin/AdminVendorOrders';
import AdminProducts from '../pages/admin/AdminProducts';
import AdminProductEdit from '../pages/admin/AdminProductEdit';
import AdminProductAnalytics from '../pages/admin/AdminProductAnalytics';
import AdminVendorProducts from '../pages/admin/AdminVendorProducts';
import AdminPlans from '../pages/admin/AdminPlans';
import AdminVendors from '../pages/admin/AdminVendors';
import AdminVendorDetail from '../pages/admin/AdminVendorDetail';
import AdminSettlements from '../pages/admin/AdminSettlements';
import AdminSettings from '../pages/admin/AdminSettings';
import AdminCoupons from '../pages/admin/AdminCoupons';
import AdminBanners from '../pages/admin/AdminBanners';

const AdminMerchantDetailRedirect = () => {
  const { id } = useParams();
  return <Navigate to={`/admin/vendors/${id}`} replace />;
};

const AppRoutes = () => {
  return (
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
  );
};

export default AppRoutes;
