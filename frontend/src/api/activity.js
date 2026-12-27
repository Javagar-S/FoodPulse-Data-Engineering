import api from './client'

export const activityApi = {

  getOrderHistory: async (orderId) => {

    const response = await api.get(

      '/activity',

      {
        params: {
          entity_type: 'ORDER',
          entity_id: orderId,
        },
      }

    )

    return response.data

  },

}