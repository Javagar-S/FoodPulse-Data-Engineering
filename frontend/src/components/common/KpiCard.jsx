import {
  TrendingUp,
  TrendingDown,
  ChevronRight,
} from 'lucide-react'

export default function KpiCard({
  label,
  value,
  icon: Icon,
  change,
  lowerIsBetter = false,
  onClick,
}) {

  const validChange =
    change != null && Number.isFinite(Number(change))

  const positive =
    Number(change) === 0 ||
    (lowerIsBetter ? Number(change) < 0 : Number(change) > 0)

  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-brand-500 hover:shadow-md"
    >

      <div className="flex items-center justify-between">

        <span className="text-sm text-slate-500">
          {label}
        </span>

        <span className="rounded-lg bg-brand-50 p-2 text-brand-700">
          {Icon && <Icon size={20} />}
        </span>

      </div>

      <p className="mt-4 text-2xl font-bold text-slate-900">
        {value ?? '—'}
      </p>

      <div className="mt-3 flex items-center gap-2 text-xs">

        {validChange && (
          <span
            className={`flex items-center gap-1 ${
              positive ? 'text-green-600' : 'text-red-600'
            }`}
          >
            {change >= 0
              ? <TrendingUp size={14} />
              : <TrendingDown size={14} />}

            {change >= 0 ? '+' : ''}
            {Number(change).toFixed(1)}%
          </span>
        )}

        <span className="text-slate-400">
          {validChange
            ? 'vs previous period'
            : 'View details'}
        </span>

        <ChevronRight
          size={14}
          className="ml-auto text-slate-400"
        />

      </div>
    </button>
  )
}