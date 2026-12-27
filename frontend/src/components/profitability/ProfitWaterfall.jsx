import { money } from '../../utils/format'
import { waterfall } from '../../utils/profitabilityMath'

export default function ProfitWaterfall({ summary, onSelect }) {
  const { steps, computed, reported, difference } = waterfall(summary)
  const min = Math.min(0, ...steps.flatMap(step => [step.start, step.end]))
  const max = Math.max(1, ...steps.flatMap(step => [step.start, step.end]))
  const span = max - min
  const position = value => (value - min) * 100 / span

  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="font-semibold">Revenue-to-profit waterfall</h2>
      <p className="mt-1 text-xs text-slate-500">Select a stage to inspect its amount and balances.</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {[['Gross sales', summary.gross_sales], ['Total deductions', Number(summary.gross_sales) - computed], ['Contribution', reported]].map(([label, value]) => (
          <div key={label} className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 text-lg font-semibold">{money(value)}</p>
          </div>
        ))}
      </div>
      <div className="mt-6 overflow-x-auto pb-2">
        <div className="flex min-w-[680px] gap-3">
          {steps.map(step => (
            <button type="button" key={step.name} onClick={() => onSelect(step)} className="group min-w-0 flex-1 rounded text-center focus-visible:outline-2 focus-visible:outline-teal-600">
              <div className="relative h-56 border-b border-slate-200">
                <div className="absolute inset-x-0 border-t border-slate-400" style={{ bottom: position(0) + '%' }} />
                <div className="absolute inset-x-2 rounded-md transition group-hover:opacity-70"
                  style={{ backgroundColor: step.color, bottom: position(Math.min(step.start, step.end)) + '%', height: Math.abs(step.end - step.start) * 100 / span + '%', minHeight: step.amount === 0 ? 1 : 2 }} />
              </div>
              <p className="mt-3 text-xs text-slate-600">{step.name}</p>
              <p className="mt-1 text-xs font-semibold">{money(step.amount)}</p>
            </button>
          ))}
        </div>
      </div>
      {Math.abs(difference) > 0.05 && (
        <p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Reported contribution differs from the calculated waterfall by {money(difference)}. Review warehouse allocations before interpreting profitability.
        </p>
      )}
      <p className="mt-3 text-xs text-slate-500">Contribution excludes fixed operating expenses. Small differences may be due to allocation rounding.</p>
    </section>
  )
}
