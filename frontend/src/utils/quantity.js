// Display conversions only. API quantities remain in their original units.
export function quantityRule(unit, purpose = 'stock') {
  const u = String(unit ?? '').trim().toLowerCase()
  const discrete = ['piece', 'pieces', 'pc', 'pcs', 'unit', 'units', 'count', 'each'].includes(u)
  const whole = purpose === 'sale' || (discrete && purpose !== 'recipe')
  return { whole, step: whole ? 1 : purpose === 'recipe' ? 0.001 : 0.1, precision: whole ? 0 : 4 }
}

export function quantityError(value, unit, { purpose = 'stock', allowZero = false } = {}) {
  const rule = quantityRule(unit, purpose)
  const text = String(value ?? '').trim()
  if (!/^\d+(?:\.\d+)?$/.test(text) || !Number.isFinite(Number(text))) return 'Enter a valid non-negative quantity.'
  const n = Number(text)
  if (!allowZero && n === 0) return 'Quantity must be greater than zero.'
  if (rule.whole && !Number.isSafeInteger(n)) return 'Enter a whole number for this item.'
  if (!rule.whole && (text.split('.')[1] || '').replace(/0+$/, '').length > rule.precision) return 'Use no more than four decimal places.'
  return ''
}

export function formatQuantity(value, unit, { purpose = 'stock', convertSmall = true } = {}) {
  if (value == null || value === '' || !Number.isFinite(Number(value))) return '—'
  let n = Number(value)
  let label = String(unit ?? '').trim()
  const u = label.toLowerCase()
  if (convertSmall && Math.abs(n) > 0 && Math.abs(n) < 1) {
    if (['kg', 'kilogram', 'kilograms'].includes(u)) { n *= 1000; label = 'g' }
    else if (['l', 'litre', 'litres', 'liter', 'liters'].includes(u)) { n *= 1000; label = 'ml' }
  }
  if (['litre', 'litres', 'liter', 'liters'].includes(label.toLowerCase())) label = 'L'
  if (['piece', 'pieces'].includes(u)) label = Math.abs(n) === 1 ? 'piece' : 'pieces'
  const text = `${n.toLocaleString('en-IN', { maximumFractionDigits: 4 })}${label ? ` ${label}` : ''}`
  return quantityRule(unit, purpose).whole && !Number.isInteger(Number(value)) ? `${text} ⚠` : text
}
