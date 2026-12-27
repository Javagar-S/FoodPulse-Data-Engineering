import api from './client'

const multipart = timeout => ({ timeout, headers: { 'Content-Type': 'multipart/form-data' } })

function uploadForm(file, source, mapping) {
  const form = new FormData()
  form.append('file', file)
  if (source != null) form.append('source', source)
  if (mapping != null) form.append('mapping', JSON.stringify(mapping))
  return form
}

export const importsApi = {
  inspectColumns: async file =>
    (await api.post('/imports/columns', uploadForm(file), multipart(60000))).data,

  preview: async (file, source, mapping) =>
    (await api.post('/imports/preview', uploadForm(file, source, mapping), multipart(60000))).data,

  importSales: async (file, source, mapping) =>
    (await api.post('/imports/sales', uploadForm(file, source, mapping), multipart(120000))).data,

  getHistory: async () => (await api.get('/imports/history')).data,
  getBatch: async id => (await api.get(`/imports/history/${id}`)).data,
}
