import { useId } from 'react'
import { quantityRule, quantityError } from '../../utils/quantity'

// Controlled raw string: invalid inputs stay visible instead of silently rounding.
// Parent must call quantityError again before submitting to the API.
export default function SmartQuantityInput({ value, onChange, unit, purpose = 'stock', allowZero = false, label = 'Quantity', disabled = false }) {
  const id = useId()
  const { whole, step } = quantityRule(unit, purpose)
  const error = quantityError(value, unit, { purpose, allowZero })
  const move = direction => {
    if (error) return
    const next = Math.round((Number(value) + direction * step) * 10000) / 10000
    if (next < 0 || (!allowZero && next === 0)) return
    onChange(String(next))
  }
  const button = 'rounded-lg border border-slate-200 px-3 py-2 font-semibold disabled:opacity-40'
  return <div className="space-y-2">
    <label htmlFor={id} className="block text-sm font-medium text-slate-700">{label} {unit && `(${unit})`}</label>
    <div className="flex items-center gap-2">
      <button type="button" aria-label={`Decrease ${label}`} className={button} disabled={disabled || Boolean(error) || Number(value)-step < (allowZero ? 0 : 0.0001)} onClick={() => move(-1)}>−</button>
      <input id={id} type="text" inputMode={whole ? 'numeric' : 'decimal'} value={value ?? ''} disabled={disabled} aria-invalid={Boolean(error)} aria-describedby={`${id}-hint`} onChange={e => onChange(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-center tabular-nums" />
      <button type="button" aria-label={`Increase ${label}`} className={button} disabled={disabled || Boolean(error)} onClick={() => move(1)}>+</button>
    </div>
    <p id={`${id}-hint`} className={`text-xs ${error ? 'text-red-600' : 'text-slate-500'}`}>{error || (whole ? 'Whole numbers only' : 'Decimals allowed; up to four places')}</p>
  </div>
}
