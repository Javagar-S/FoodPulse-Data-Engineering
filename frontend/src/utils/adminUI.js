export const panel =
  'min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm'

export const control =
  'rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm'

export const primary =
  'rounded-lg bg-brand-600 px-4 py-3 text-sm font-medium text-white disabled:opacity-50'

export function dateTime(value) {

  if (!value) return '—'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return '—'

  return date.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
  })
}
