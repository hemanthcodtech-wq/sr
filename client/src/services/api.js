import axios from 'axios';

// Support deployed backend API URL via VITE_API_URL or fallback to relative '/api'
const getBaseUrl = () => {
  const envUrl = import.meta.env.VITE_API_URL;
  if (!envUrl) return '/api';
  if (envUrl.startsWith('/')) return envUrl;
  const trimmed = envUrl.replace(/\/+$/, '');
  return trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`;
};

const API_BASE_URL = getBaseUrl();

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to attach JWT token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
      delete config.headers['Content-Type'];
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor for auto cache invalidation & handling 401 unauth
api.interceptors.response.use(
  (response) => {
    const method = (response?.config?.method || 'get').toLowerCase();
    if (['post', 'put', 'patch', 'delete'].includes(method)) {
      const reqUrl = String(response?.config?.url || '');
      let prefix = '';
      if (reqUrl.includes('/products')) prefix = '/products';
      else if (reqUrl.includes('/vendors')) prefix = '/vendors/public-stores';
      else if (reqUrl.includes('/banners')) prefix = '/banners';
      else if (reqUrl.includes('/contact') || reqUrl.includes('/settings')) prefix = '/contact/site-settings';

      if (typeof window !== 'undefined' && prefix) {
        window.dispatchEvent(new CustomEvent('sr-api-cache-invalidate', { detail: { prefix } }));
      }
    }
    return response;
  },
  (error) => {
    if (error.response && error.response.status === 401) {
      // If unauthorized and token exists, clear expired token
      if (localStorage.getItem('token')) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.dispatchEvent(new Event('auth-expired'));
      }
    }
    return Promise.reject(error);
  }
);

export default api;
