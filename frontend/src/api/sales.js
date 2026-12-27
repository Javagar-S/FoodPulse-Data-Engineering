import api from './client'

export const salesApi = {

  getChannels: async () => {

    const response = await api.get(
      '/sales/channels'
    )

    return response.data

  },

  getMenu: async () => {

    const response = await api.get(
      '/menu/items'
    )

    return response.data

  },

  getOrders: async (params = {}) => {

    const response = await api.get(
      '/sales/orders',
      { params }
    )

    return response.data

  },

  getOrder: async (id) => {

    const response = await api.get(
      `/sales/orders/${id}`
    )

    return response.data

  },

  createOrder: async (payload) => {

    const response = await api.post(
      '/sales/orders',
      payload
    )

    return response.data

  },

  updateOrder: async (id, payload) => {

    const response = await api.patch(

      `/sales/orders/${id}`,

      payload

    )

    return response.data

  },

  updateOrderStatus: async (id, payload) => {

    const response = await api.patch(

      `/sales/orders/${id}/status`,

      payload

    )

    return response.data

  },

}