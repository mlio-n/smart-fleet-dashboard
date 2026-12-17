import axios from 'axios';

const api = axios.create({
  baseURL: 'http://localhost:8000',
  timeout: 15000,
});

export const fetchOrders = (status) =>
  api.get('/orders', { params: status ? { status } : {} }).then((r) => r.data);

export const fetchStats = () => api.get('/orders/stats').then((r) => r.data);

export const createOrder = (payload) =>
  api.post('/orders', payload).then((r) => r.data);

export const deleteOrder = (orderId) =>
  api.delete(`/orders/${orderId}`).then((r) => r.data);

export const clearAllOrders = () =>
  api.delete('/orders').then((r) => r.data);

export const updateOrder = (orderId, payload) =>
  api.patch(`/orders/${orderId}`, payload).then((r) => r.data);

export const regeocodeOrder = (orderId) =>
  api.post(`/orders/${orderId}/regeocode`).then((r) => r.data);

export const resolveAnomaly = (orderId, payload) =>
  api.patch(`/orders/${orderId}/resolve`, payload).then((r) => r.data);

export const geocodeAddress = (q) =>
  api.get('/orders/geocode', { params: { q } }).then((r) => r.data);

export const generateRoutes = (payload) =>
  api.post('/routes/generate', payload, { timeout: 120000 }).then((r) => r.data);

export const resetRoutes = () =>
  api.post('/routes/reset').then((r) => r.data);

export const exportRoutesGeoJSON = () =>
  api.get('/routes/export').then((r) => r.data);

export default api;
