export function finite(value) {
  if (value == null || value === '' || typeof value === 'boolean') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export function amount(value) {
  return finite(value) ?? 0
}

export function ratio(numerator, denominator) {
  const n = finite(numerator)
  const d = finite(denominator)
  return n == null || d == null || d <= 0 ? null : n * 100 / d
}

export function dateDuration(start, end) {
  if (!start || !end) return null
  const a = Date.parse(start)
  const b = Date.parse(end)
  return Number.isFinite(a) && Number.isFinite(b) ? (b - a) / 86400000 + 1 : null
}

export function allowHourly(filters) {
  if (['today', 'week'].includes(filters.period)) return true
  if (filters.period !== 'custom') return false
  const duration = dateDuration(filters.start_date, filters.end_date)
  return duration != null && duration >= 1 && duration <= 7
}

export function normalizeProfitFilters(filters) {
  return filters.group === 'hourly' && !allowHourly(filters)
    ? { ...filters, group: 'daily' }
    : filters
}

export function dateError(filters, today) {
  if (filters.period !== 'custom') return ''
  const duration = dateDuration(filters.start_date, filters.end_date)
  if (duration == null || duration < 1 || !Number.isInteger(duration)) return 'Select a valid custom date range.'
  if (duration > 366) return 'Choose a date range of no more than 366 days.'
  if (filters.end_date > today) return 'End date cannot be in the future.'
  return ''
}

export function waterfall(summary) {
  const gross = amount(summary.gross_sales)
  let balance = gross
  const steps = [{ name: 'Gross sales', start: 0, end: gross, amount: gross, color: '#0d9488' }]
  const costs = [
    ['Discounts', summary.total_discounts],
    ['Food cost', summary.total_food_cost],
    ['Commission', summary.total_commission],
    ['Packaging', summary.total_packaging_cost],
  ]
  for (const [name, raw] of costs) {
    const deduction = amount(raw)
    steps.push({ name, start: balance, end: balance - deduction, amount: -deduction, color: '#dc2626' })
    balance -= deduction
  }
  const reported = amount(summary.contribution_profit)
  const difference = reported - balance
  if (Math.abs(difference) > 0.05) {
    steps.push({ name: 'Unreconciled difference', start: balance, end: reported, amount: difference, color: '#d97706' })
  }
  steps.push({ name: 'Contribution', start: 0, end: reported, amount: reported, color: reported >= 0 ? '#16a34a' : '#dc2626' })
  return { steps, computed: balance, reported, difference }
}

export function historicalScenario(dish) {
  const units = finite(dish.units_sold)
  if (!(units > 0)) return null
  const fields = ['net_sales', 'total_food_cost', 'total_commission', 'total_packaging_cost', 'contribution_profit']
  if (fields.some(key => finite(dish[key]) == null)) return null
  const revenue = amount(dish.net_sales)
  if (revenue < 0 || ['total_food_cost', 'total_commission', 'total_packaging_cost'].some(key => amount(dish[key]) < 0)) return null
  return {
    price: revenue / units,
    food: amount(dish.total_food_cost) / units,
    fee: revenue > 0 ? amount(dish.total_commission) * 100 / revenue : 0,
    pack: amount(dish.total_packaging_cost) / units,
    units,
    historicalProfit: amount(dish.contribution_profit) / units,
    zeroRevenueCommission: revenue === 0 && amount(dish.total_commission) > 0,
  }
}

export function calculateScenario({ price, food, fee, pack, units, historicalProfit }) {
  const commission = price * fee / 100
  const contribution = price - food - commission - pack
  return {
    commission, contribution, margin: ratio(contribution, price),
    revenue: price * units, totalContribution: contribution * units,
    difference: (contribution - historicalProfit) * units,
  }
}
