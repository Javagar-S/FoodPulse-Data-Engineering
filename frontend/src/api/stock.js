import api from './client'

export const stockApi = {

  getCatalog: async () =>
    (await api.get('/stock-management/catalog')).data,

  getMovements: async (days = 30) =>
    (await api.get('/stock-management/movements', {
      params: { days },
    })).data,

  saveIngredient: async (payload, id) =>
    (
      id
        ? await api.put(
            `/stock-management/ingredients/${id}`,
            payload
          )
        : await api.post(
            '/stock-management/ingredients',
            payload
          )
    ).data,

  recordMovement: async payload =>
    (await api.post(
      '/stock-management/movements',
      payload
    )).data,

  correctMovement: async (id, payload) =>
    (await api.patch(
      `/stock-management/movements/${id}`,
      payload
    )).data,
}
