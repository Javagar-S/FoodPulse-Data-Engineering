import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Cell,
} from 'recharts'

import { money } from '../../utils/format'
import { classifyMenu } from '../../utils/menuClassification'

const colors = {
  Star: '#16a34a',
  Plowhorse: '#d97706',
  Puzzle: '#2563eb',
  'Low performer': '#dc2626',
}

export default function MenuMatrix({
  items,
  onSelect,
}) {
  const model = classifyMenu(items)

  return (
    <section className="rounded-xl border bg-white p-5">

      <h2 className="font-semibold">
        Menu engineering matrix
      </h2>

      <p className="mt-1 text-xs text-slate-500">
        Select a dish to examine popularity and contribution.
      </p>

      {model.items.length ? (
        <div className="mt-5 h-80">

          <ResponsiveContainer width="100%" height="100%">

            <ScatterChart
              margin={{
                top: 15,
                right: 20,
                bottom: 20,
                left: 10,
              }}
            >

              <CartesianGrid strokeDasharray="3 3" />

              <XAxis
                type="number"
                dataKey="units"
                name="Units sold"
                label={{
                  value: 'Popularity — units sold',
                  position: 'bottom',
                }}
              />

              <YAxis
                type="number"
                dataKey="profitPerUnit"
                name="Contribution per unit"
                tickFormatter={v => `₹${v.toFixed(0)}`}
              />

              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) {
                    return null
                  }

                  const row = payload[0].payload

                  return (
                    <div className="rounded-lg border bg-white p-3 text-sm shadow">
                      <strong>{row.dish_name}</strong>
                      <p>{row.units} units sold</p>
                      <p>{money(row.profitPerUnit)} per unit</p>
                      <p>{row.classification}</p>
                    </div>
                  )
                }}
              />

              <ReferenceLine
                x={model.popularityThreshold}
                stroke="#64748b"
                strokeDasharray="5 5"
              />

              <ReferenceLine
                y={model.profitThreshold}
                stroke="#64748b"
                strokeDasharray="5 5"
              />

              <Scatter
                data={model.items}
                cursor="pointer"
                onClick={entry =>
                  onSelect(entry.payload ?? entry)
                }
              >
                {model.items.map(row => (
                  <Cell
                    key={row.menu_item_id}
                    fill={colors[row.classification]}
                  />
                ))}
              </Scatter>

            </ScatterChart>

          </ResponsiveContainer>

        </div>
      ) : (
        <p className="py-16 text-center text-slate-500">
          No matching historical dish sales.
        </p>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">

        {Object.entries(colors).map(([name, color]) => (
          <div key={name} className="flex items-center gap-2 text-sm">
            <span
              className="h-3 w-3 rounded-full"
              style={{ backgroundColor: color }}
            />

            {name}
          </div>
        ))}

      </div>

      <p className="mt-3 text-xs text-slate-500">
        Classification is relative to dishes sold in the
        selected period, not an absolute profitability target.
      </p>

    </section>
  )
}
