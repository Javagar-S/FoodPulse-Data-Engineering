import api from './client'

export const salesApi = {
  getChannels: async () => (await api.get('/sales/channels')).data,
  getMenu: async () => (await api.get('/menu/items')).data,
  getOrders: async (params = {}, signal) => (await api.get('/sales/orders', { params, signal })).data,
  getSummary: async (params = {}, signal) => (await api.get('/sales/summary', { params, signal })).data,
  getOrder: async (id) => (await api.get(`/sales/orders/${id}`)).data,
  createOrder: async (payload) => (await api.post('/sales/orders', payload)).data,
  updateOrder: async (id, payload) => (await api.patch(`/sales/orders/${id}`, payload)).data,
  updateOrderStatus: async (id, payload) => (await api.patch(`/sales/orders/${id}/status`, payload)).data,
}
