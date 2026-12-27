const columns = ['external_order_id','order_date','sku','quantity','unit_price','unit_food_cost','order_type','discount_amount','commission_amount','packaging_cost','tax_amount']
export const canonicalMapping = Object.fromEntries(columns.map(key => [key, key]))

export function parseQuality(response) {
  const raw = response?.data ?? response
  if (!raw || typeof raw !== 'object') throw new Error('Missing data quality report.')
  const keys = ['source_rows','blank_rows_removed','processed_rows','cleaned_rows','candidate_orders','candidate_rows','duplicate_orders','duplicate_rows','rejected_rows','invalid_orders_with_id','total_issues']
  const result = { ...raw }
  for (const key of keys) {
    const v = raw[key]
    if (v == null || v === '' || !Number.isSafeInteger(Number(v)) || Number(v) < 0) throw new Error('Missing or invalid quality metric: ' + key)
    result[key] = Number(v)
  }
  if (result.candidate_rows + result.duplicate_rows + result.rejected_rows !== result.processed_rows || result.processed_rows + result.blank_rows_removed !== result.source_rows) throw new Error('Quality row counts do not reconcile.')
  if (result.rejected_rows === 0 && typeof raw.cleaned_csv !== 'string') throw new Error('Normalized CSV is missing.')
  return result
}

export function canImportCleaned(quality, validation) {
  return Boolean(quality && validation && quality.rejected_rows === 0 &&
    quality.candidate_orders > 0 && typeof quality.cleaned_csv === 'string' &&
    validation.valid_orders > 0 && validation.rejected_orders === 0 &&
    validation.total_rows === quality.processed_rows &&
    validation.valid_orders + validation.duplicate_orders === quality.candidate_orders + quality.duplicate_orders)
}
