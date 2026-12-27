export const fields = [
  {
    key: 'external_order_id',
    label: 'Order reference',
    required: true,
    aliases: ['orderid', 'orderreference', 'orderno'],
  },
  {
    key: 'order_date',
    label: 'Order date',
    required: true,
    aliases: ['date', 'datetime', 'orderdatetime'],
  },
  {
    key: 'sku',
    label: 'Dish code / SKU',
    required: true,
    aliases: ['itemcode', 'productcode', 'dishcode'],
  },
  {
    key: 'quantity',
    label: 'Quantity',
    required: true,
    aliases: ['qty', 'units', 'itemquantity'],
  },
  {
    key: 'unit_price',
    label: 'Selling price per unit',
    required: true,
    aliases: ['price', 'sellingprice', 'itemprice'],
  },
  {
    key: 'unit_food_cost',
    label: 'Historical food cost per unit',
    required: true,
    aliases: ['foodcost', 'unitcost', 'preparationcost'],
  },
  {
    key: 'order_type',
    label: 'Order type',
    required: true,
    aliases: ['type', 'servicetype'],
  },
  {
    key: 'discount_amount',
    label: 'Order discount',
    required: false,
    aliases: ['discount', 'discountvalue'],
  },
  {
    key: 'commission_amount',
    label: 'Platform commission',
    required: false,
    aliases: ['commission', 'platformfee'],
  },
  {
    key: 'packaging_cost',
    label: 'Packaging expense',
    required: false,
    aliases: ['packaging', 'packingcharge'],
  },
  {
    key: 'tax_amount',
    label: 'Tax amount',
    required: false,
    aliases: ['tax', 'gst'],
  },
]

const normalize = value =>
  String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

export function automaticMapping(columns) {
  const used = new Set()
  const mapping = {}

  for (const field of fields) {

    const aliases = [
      normalize(field.key),
      ...field.aliases,
    ]

    const candidates = columns.filter(col => !used.has(col) && aliases.includes(normalize(col)))
    const exact = candidates.filter(col => normalize(col) === normalize(field.key))
    const column = exact.length === 1 ? exact[0] : candidates.length === 1 ? candidates[0] : undefined

    if (column != null) {
      mapping[field.key] = column
      used.add(column)
    }
  }

  return mapping
}

export function unwrap(response) {
  if (response?.status === 'error' || response?.success === false) {
    throw new Error(typeof response.message === 'string' ? response.message : typeof response.error === 'string' ? response.error : 'The server rejected the request.')
  }
  return response?.data ?? response
}

export function parsePreview(response) {
  const raw = response?.columns || response?.preview ? response : unwrap(response)
  const data = raw?.preview && !Array.isArray(raw.preview) ? raw.preview : raw
  const columns = data?.columns
  if (!Array.isArray(columns) || !columns.length ||
    columns.some(column => typeof column !== 'string' || !column.trim()) ||
    new Set(columns).size !== columns.length) {
    throw new Error('Preview requires unique, non-empty text column names.')
  }
  const rows = data.preview_rows ?? data.sample_rows ?? data.rows ?? data.preview ?? data.sample ?? data.data ?? []
  return { columns, rows: Array.isArray(rows) ? rows.slice(0, 10) : [], totalRows: data.total_rows ?? data.row_count ?? null }
}

export function backendMapping(mapping, columns) {
  const entries = Object.entries(mapping).filter(([, column]) => Boolean(column))
  if (fields.some(field => field.required && !mapping[field.key])) throw new Error('Map every required field.')
  if (new Set(entries.map(([, column]) => column)).size !== entries.length) throw new Error('Each source column can only be mapped once.')
  if (entries.some(([key, column]) => !fields.some(field => field.key === key) || !columns.includes(column))) throw new Error('Invalid source or target column.')
  return Object.fromEntries(entries.map(([field, column]) => [column, field]))
}

export function previewWarnings(rows, columns, mapping) {
  const value = (row, field) => Array.isArray(row) ? row[columns.indexOf(mapping[field])] : row?.[mapping[field]]
  const issues = []
  rows.forEach((row, index) => {
    const warnings = []
    for (const field of fields.filter(field => field.required)) {
      const v = value(row, field.key)
      if (v == null || String(v).trim() === '') warnings.push(field.label + ' missing')
    }
    const quantity = Number(value(row, 'quantity'))
    if (!Number.isInteger(quantity) || quantity <= 0) warnings.push('Quantity must be a positive whole number')
    for (const field of ['unit_price', 'unit_food_cost', 'discount_amount', 'commission_amount', 'packaging_cost', 'tax_amount']) {
      if (!mapping[field]) continue
      const v = value(row, field)
      if (v != null && String(v).trim() !== '' && (!Number.isFinite(Number(v)) || Number(v) < 0)) warnings.push(field + ' must be non-negative')
    }
    const type = String(value(row, 'order_type') ?? '').trim().toUpperCase()
    if (type && !['DINE_IN', 'TAKEAWAY', 'DELIVERY'].includes(type)) warnings.push('Review order type')
    if (warnings.length) issues.push({ row: index + 1, messages: warnings })
  })
  return issues
}

export function normalizeBatch(response) {
  const raw = response?.id != null ? response : unwrap(response)
  const batch = raw?.batch ?? raw
  if (!batch || typeof batch !== 'object' || Array.isArray(batch)) throw new Error('Unexpected import batch response. Check history before retrying.')
  return { ...batch, errors: batch.errors ?? batch.error_details ?? batch.rejection_details ?? batch.rejected_details ?? null }
}

export function normalizeHistory(response) {
  const raw = unwrap(response)
  const rows = Array.isArray(raw) ? raw : raw?.batches ?? raw?.imports ?? raw?.history
  if (!Array.isArray(rows)) throw new Error('Unexpected import history response.')
  return rows.map(normalizeBatch)
}

export function normalizeChannels(response) {
  const raw = unwrap(response)
  const channels = Array.isArray(raw) ? raw : raw?.channels
  if (!Array.isArray(channels)) throw new Error('Unexpected sales channel response.')
  return channels.filter(channel => channel?.code && channel?.name)
}

export function countTotal(rows, key) {
  let total = 0
  for (const row of rows) {
    const value = row[key]
    if (value == null || value === '' || !Number.isSafeInteger(Number(value)) || Number(value) < 0) return null
    total += Number(value)
  }
  return total
}

export function parseValidation(response) {
  const raw = unwrap(response)
  for (const key of ['valid_orders', 'duplicate_orders', 'rejected_orders', 'total_rows']) {
    const value = raw?.[key]
    if (value == null || value === '' || !Number.isSafeInteger(Number(value)) || Number(value) < 0) {
      throw new Error('Validation response is missing a reliable ' + key + ' count.')
    }
  }
  return {
    ...raw,
    valid_orders: Number(raw.valid_orders),
    duplicate_orders: Number(raw.duplicate_orders),
    rejected_orders: Number(raw.rejected_orders),
    total_rows: Number(raw.total_rows),
    preview: Array.isArray(raw.preview) ? raw.preview : [],
    errors: Array.isArray(raw.errors) ? raw.errors : [],
    duplicates: Array.isArray(raw.duplicates) ? raw.duplicates : [],
  }
}
