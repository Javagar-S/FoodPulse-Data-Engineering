
import api from './client'

export const analyticsApi = {
  getSummary: async (days = 30) => {
    const response = await api.get('/analytics/summary', {
      params: { days },
    })

    return response.data
  },

  getTrends: async (days = 30) => {
    const response = await api.get('/analytics/trends', {
      params: { days },
    })

    return response.data
  },

  getChannels: async (days = 30) => {
    const response = await api.get('/analytics/channels', {
      params: { days },
    })

    return response.data
  },

  getDishes: async (days = 30) => {
    const response = await api.get('/analytics/dishes', {
      params: { days },
    })

    return response.data
  },

  getCategories: async (days = 30) => {
    const response = await api.get('/analytics/categories', {
      params: { days },
    })

    return response.data
  },

  getInventory: async () => {
    const response = await api.get('/analytics/inventory')

    return response.data
  },

  getWastage: async (days = 30) => {
    const response = await api.get('/analytics/wastage', {
      params: { days },
    })

    return response.data
  },

  getPipelineHistory: async () => {
    const response = await api.get('/analytics/pipeline')

    return response.data
  },

  getFreshness: async () => {
    const response = await api.get('/analytics/freshness')

    return response.data
  },

  getDashboard: async (filters, signal) => {
    const response = await api.get('/analytics/dashboard', {
      params: filters,
      signal,
    })

    return response.data
  },
}
