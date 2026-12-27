import api from './client'

export const menuApi = {
  getCatalog: async () => {
    const response = await api.get(
      '/menu-management/catalog'
    )
    return response.data
  },

  saveItem: async (payload, id = null) => {
    const response = id == null
      ? await api.post(
          '/menu-management/items',
          payload
        )
      : await api.put(
          `/menu-management/items/${id}`,
          payload
        )

    return response.data
  },

  saveRecipe: async (id, ingredients) => {
    const response = await api.put(
      `/menu-management/items/${id}/recipe`,
      {
        ingredients,
        reason: 'Recipe updated by user',
      }
    )

    return response.data
  },
}
