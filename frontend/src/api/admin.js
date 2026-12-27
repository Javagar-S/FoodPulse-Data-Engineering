import api from './client'
import { expectList, expectObject, normalizePipeline } from '../utils/adminContract'

export const adminApi = {
  getPipeline: async () => normalizePipeline((await api.get('/analytics/pipeline')).data),
  getFreshness: async () => expectObject((await api.get('/analytics/freshness')).data, 'freshness'),
  getActivity: async (params = {}) => expectList((await api.get('/settings/activity-history', { params })).data, 'activity history'),
  getSettings: async () => {
    const data = expectObject((await api.get('/settings')).data, 'settings')
    if (!data.restaurant || !data.account || !data.configuration) throw new Error('Unexpected settings fields')
    return data
  },
  updateRestaurant: async payload =>
    expectObject((await api.patch('/settings/restaurant', payload)).data, 'restaurant'),
}
