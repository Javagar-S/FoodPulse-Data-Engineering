import { useState } from 'react'
import QuantityControl from '../common/QuantityControl'
import { money, percent, number } from '../../utils/format'
import { calculateScenario, historicalScenario } from '../../utils/profitabilityMath'

const round = n => Number(n.toFixed(4))
function Scenario({ dish }) {
  const baseline = historicalScenario(dish)
  const initial = () => ({ price: round(baseline.price), food: round(baseline.food), fee: round(baseline.fee), pack: round(baseline.pack), units: baseline.units })
  const [values, setValues] = useState(initial)
  const result = calculateScenario({ ...values, historicalProfit: baseline.historicalProfit })
  const controls = [
    ['price', 'Net selling price per unit', '₹', 0.0001, Math.max(500, baseline.price * 3)],
    ['food', 'Food cost per unit', '₹', 0.0001, Math.max(200, baseline.food * 3)],
    ['fee', 'Commission percentage', '%', 0.0001, Math.max(100, baseline.fee)],
    ['pack', 'Packaging per unit', '₹', 0.0001, Math.max(100, baseline.pack * 3)],
    ['units', 'Scenario sales quantity', 'units', 1, Math.max(1000, baseline.units * 3)],
  ]
  return (
    <div className="space-y-4">
      <button type="button" onClick={() => setValues(initial())} className="text-sm font-medium text-brand-700">Reset to historical averages</button>
      {baseline.zeroRevenueCommission && <p className="rounded bg-amber-50 p-3 text-sm text-amber-800">Historical sales had zero net revenue but recorded commission. A commission percentage cannot be inferred; enter a scenario assumption.</p>}
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-4">
          {controls.map(([key, label, unit, step, max]) => (
            <section key={key}>
              <p className="mb-2 text-sm font-medium">{label}</p>
              <QuantityControl value={values[key]} onChange={value => setValues(old => ({ ...old, [key]: key === 'units' ? Math.round(value) : value }))} min={0} max={max} step={step} unit={unit} showSlider />
            </section>
          ))}
        </div>
        <div className="space-y-3 rounded-xl bg-slate-50 p-5">
          {[
            ['Historical contribution / unit', money(baseline.historicalProfit)],
            ['Scenario food cost / unit', money(values.food)],
            ['Scenario commission / unit', money(result.commission)],
            ['Scenario packaging / unit', money(values.pack)],
            ['Scenario contribution / unit', money(result.contribution)],
            ['Scenario margin', percent(result.margin)],
            ['Scenario revenue', money(result.revenue)],
            ['Scenario units', number(values.units)],
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3 border-b border-slate-200 pb-2 text-sm"><span>{label}</span><strong>{value}</strong></div>
          ))}
          <p className="text-sm text-slate-500">Estimated contribution for selected quantity</p>
          <p className={'text-3xl font-bold ' + (result.totalContribution < 0 ? 'text-red-600' : 'text-green-700')}>{money(result.totalContribution)}</p>
          <p className="text-sm">Difference from historical unit economics at the same quantity</p>
          <p className={'text-xl font-semibold ' + (result.difference < 0 ? 'text-red-600' : 'text-green-700')}>{money(result.difference)}</p>
          {result.contribution < 0 && <p className="text-sm text-red-600">Variable expenses exceed the scenario selling price.</p>}
          <p className="text-xs text-slate-500">Scenario only. Assumes the selected sales volume, excludes fixed expenses and does not predict demand or change any records.</p>
        </div>
      </div>
    </div>
  )
}

export default function ProfitSimulator({ dishes = [] }) {
  const available = dishes.filter(dish => historicalScenario(dish) != null)
  const [selected, setSelected] = useState('')
  const dish = available.find(row => String(row.menu_item_id) === selected) || available[0]
  return (
    <section className="min-w-0 space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div><h2 className="font-semibold">What-if profitability simulator</h2><p className="mt-1 text-xs text-slate-500">Evaluate changes to prices, variable costs and sales volume without modifying actual records.</p></div>
      {!dish ? <p className="text-sm text-slate-500">No usable historical unit economics for this selection.</p> : <>
        <label className="block text-sm">Select dish
          <select value={String(dish.menu_item_id)} onChange={e => setSelected(e.target.value)} className="mt-2 w-full rounded-lg border border-slate-200 bg-white p-3">
            {available.map(row => <option key={row.menu_item_id} value={String(row.menu_item_id)}>{row.dish_name}</option>)}
          </select>
        </label>
        <Scenario key={JSON.stringify(dish)} dish={dish} />
      </>}
    </section>
  )
}
