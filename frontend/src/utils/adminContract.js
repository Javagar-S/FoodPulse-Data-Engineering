export function unwrap(data) {
  if (data && typeof data === 'object' && !Array.isArray(data) && 'data' in data) return data.data
  return data
}
export function expectList(data, label) {
  const result = unwrap(data)
  if (!Array.isArray(result)) throw new Error(`Unexpected ${label} response`)
  return result
}
export function expectObject(data, label) {
  const result = unwrap(data)
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    throw new Error(`Unexpected ${label} response`)
  }
  return result
}
export function normalizePipeline(data) {
  return expectList(data, 'pipeline history').map(row => ({
    ...row,
    status: typeof row.status === 'string' ? row.status.toUpperCase() : 'UNKNOWN',
  })).sort((a,b) => {
    const time = row => Date.parse(row.loaded_at || row.extracted_at || row.started_at || '') || 0
    return time(b) - time(a)
  })
}
