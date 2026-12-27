import { RotateCcw } from 'lucide-react'
import { defaultFilters } from '../../utils/dashboardFilters'

const periods = [
  { label: 'Today', value: 'today' },
  { label: 'Last 7 days', value: 'week' },
  { label: 'Last 30 days', value: 'month' },
  { label: 'Last 365 days', value: 'year' },
  { label: 'Custom', value: 'custom' },
]

const control =
  'mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-brand-600'

function allowsHourly(filters) {
  if (['today', 'week'].includes(filters.period)) {
    return true
  }

  if (filters.period !== 'custom') return false

  const days =
    (Date.parse(filters.end_date) -
      Date.parse(filters.start_date)) / 86400000

  return Number.isFinite(days) && days >= 0 && days <= 6
}

export default function DashboardFilters({
  filters,
  setFilters,
  options,
  compare,
  setCompare,
}) {
  const update = (key, value) => {
    setFilters((old) => {
      const next = { ...old, [key]: value }

      if (next.group === 'hourly' && !allowsHourly(next)) {
        next.group = 'daily'
      }

      return next
    })
  }

  const changePeriod = (period) => {
    setFilters((old) => ({
      ...old,
      period,
      group:
        period === 'today'
          ? 'hourly'
          : period === 'year'
            ? 'monthly'
            : 'daily',
    }))
  }

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">

        {periods.map((period) => (
          <button
            key={period.value}
            type="button"
            onClick={() => changePeriod(period.value)}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              filters.period === period.value
                ? 'bg-brand-600 text-white'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {period.label}
          </button>
        ))}

        <button
          type="button"
          onClick={() => setFilters({ ...defaultFilters })}
          className="ml-auto flex items-center gap-2 text-sm text-slate-500"
        >
          <RotateCcw size={16} />
          Reset
        </button>

      </div>

      {filters.period === 'custom' && (
        <div className="grid gap-3 sm:grid-cols-2">

          <label className="text-sm">
            Start date

            <input
              type="date"
              value={filters.start_date}
              onChange={(e) =>
                update('start_date', e.target.value)
              }
              className={control}
            />
          </label>

          <label className="text-sm">
            End date

            <input
              type="date"
              min={filters.start_date}
              value={filters.end_date}
              onChange={(e) =>
                update('end_date', e.target.value)
              }
              className={control}
            />
          </label>

        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">

        <label className="text-sm text-slate-500">
          Sales channel

          <select
            value={filters.channel_id}
            onChange={(e) =>
              update('channel_id', e.target.value)
            }
            className={control}
          >
            <option value="">All channels</option>

            {(options?.channels ?? []).map((channel) => (
              <option
                key={channel.channel_id}
                value={channel.channel_id}
              >
                {channel.channel_name}
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm text-slate-500">
          Food category

          <select
            value={filters.category}
            onChange={(e) =>
              update('category', e.target.value)
            }
            className={control}
          >
            <option value="">All categories</option>

            {(options?.categories ?? []).map((category) => (
              <option
                key={category.category_name}
                value={category.category_name}
              >
                {category.category_name}
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm text-slate-500">
          Group charts by

          <select
            value={filters.group}
            onChange={(e) =>
              update('group', e.target.value)
            }
            className={control}
          >
            <option
              value="hourly"
              disabled={!allowsHourly(filters)}
            >
              Hourly
            </option>

            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
        </label>

        <label className="flex items-center gap-2 self-end rounded-lg bg-slate-50 p-3 text-sm">
          <input
            type="checkbox"
            checked={compare}
            onChange={(e) =>
              setCompare(e.target.checked)
            }
            className="accent-teal-600"
          />

          Compare previous period
        </label>

      </div>
    </section>
  )
}