const validNumber = (value) =>
  value != null &&
  value !== '' &&
  Number.isFinite(Number(value))

export const money = (value) =>
  validNumber(value)
    ? new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 2,
      }).format(Number(value))
    : '—'

export const number = (value) =>
  validNumber(value)
    ? new Intl.NumberFormat('en-IN').format(Number(value))
    : '—'

export const percent = (value) =>
  validNumber(value)
    ? `${Number(value).toFixed(1)}%`
    : '—'

export function growth(current, previous) {
  if (
    !validNumber(current) ||
    !validNumber(previous) ||
    Number(previous) <= 0
  ) {
    return null
  }

  return (
    (Number(current) - Number(previous)) /
    Number(previous)
  ) * 100
}