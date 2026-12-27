import api from './client'

export const dataQualityApi = {
  validate: async (
    file,
    source,
    mapping,
    dateFormat
  ) => {
    const form = new FormData()

    form.append('file', file)
    form.append('source', source)

    form.append(
      'mapping',
      JSON.stringify(mapping)
    )

    form.append('date_format', dateFormat)

    const response = await api.post(
      '/data-quality/validate',
      form,
      { timeout: 120000, headers: { 'Content-Type': 'multipart/form-data' } }
    )

    return response.data
  },
}
