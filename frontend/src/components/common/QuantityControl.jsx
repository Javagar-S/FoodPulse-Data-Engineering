import { Minus, Plus } from 'lucide-react'

export default function QuantityControl({
  value = 1,
  onChange,
  min = 1,
  max = 100,
  step = 1,
  unit = '',
  showSlider = false,
}) {
  const update = (next) => {
    if (!Number.isFinite(next)) return

    const bounded = Math.min(max, Math.max(min, next))
    onChange(Number(bounded.toFixed(4)))
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">

        <button
          type="button"
          disabled={value <= min}
          onClick={() => update(Number(value) - step)}
          aria-label="Decrease quantity"
          className="rounded-lg border border-slate-200 p-3 hover:bg-slate-100 disabled:opacity-40"
        >
          <Minus size={18} />
        </button>

        <input
          type="number"
          aria-label={`Quantity ${unit}`}
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            if (e.target.value !== '') {
              update(Number(e.target.value))
            }
          }}
          className="min-w-0 flex-1 rounded-lg border border-slate-200 p-3 text-center font-semibold"
        />

        <button
          type="button"
          disabled={value >= max}
          onClick={() => update(Number(value) + step)}
          aria-label="Increase quantity"
          className="rounded-lg border border-slate-200 p-3 hover:bg-slate-100 disabled:opacity-40"
        >
          <Plus size={18} />
        </button>

        {unit && (
          <span className="text-sm text-slate-500">
            {unit}
          </span>
        )}

      </div>

      {showSlider && (
        <input
          type="range"
          aria-label={`Adjust quantity ${unit}`}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) =>
            update(Number(e.target.value))
          }
          className="w-full accent-teal-600"
        />
      )}

    </div>
  )
}