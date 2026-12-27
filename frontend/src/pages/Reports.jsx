import { useCallback, useState } from 'react'
import { useAdminRequest } from '../hooks/useAdminRequest'
import './Reports.print.css'

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts'

import { Download, Printer } from 'lucide-react'

import { analyticsApi } from '../api/analytics'
import { stockApi } from '../api/stock'
import { exportCsv } from '../utils/exportCsv'

import { money, percent, number } from '../utils/format'

import { PageHeader, LoadState, DataTable, StatGrid } from '../components/common/AdminUI'
import { dateTime, panel, control, primary } from '../utils/adminUI'

const reportTypes = [
  ['summary', 'Executive summary'],
  ['daily', 'Daily performance'],
  ['channels', 'Sales channel performance'],
  ['dishes', 'Dish profitability'],
  ['inventory', 'Current inventory valuation'],
  ['wastage', 'Recorded wastage'],
]

const labels = {
  gross_sales: 'Gross sales',
  net_sales: 'Net sales',
  total_orders: 'Completed orders',
  total_discounts: 'Discounts',
  total_food_cost: 'Food cost',
  total_commission: 'Commission',
  total_packaging_cost: 'Packaging',
  contribution_profit: 'Contribution profit',
  contribution_margin: 'Contribution margin',
  average_order_value: 'Average order value',
}

const moneyColumn = (key, label) => ({
  key,
  label,
  render: row => row[key] == null ? '—' : money(row[key]),
})

export default function Reports() {

  const [type, setType] = useState('summary')
  const [days, setDays] = useState(30)

  const [refresh, setRefresh] = useState(0)

  const operational =
    ['inventory', 'wastage'].includes(type)

  const load = useCallback(async () => {
    if (type === 'inventory') return stockApi.getCatalog()
    if (type === 'wastage') {
      const rows = await stockApi.getMovements(days)
      return rows.filter(row => row.movement_type === 'WASTAGE')
    }
    const result = await analyticsApi.getDashboard({
      period: days === 1 ? 'today' : days === 7 ? 'week' : 'month',
      group: 'daily',
    })
    if (!result?.summary || !result?.period) throw new Error('Unexpected analytics response')
    return {
      ...result,
      trends: result.trends || [],
      channels: result.channels || [],
      dishes: (result.dishes || []).map(dish => ({
        ...dish, units_sold: dish.units_sold ?? dish.quantity_sold,
      })),
    }
  }, [type, days])
  const { data, loading, error } = useAdminRequest(`${type}:${days}:${refresh}`, load)

  let rows = []
  let columns = []

  if (data) {

    if (type === 'summary') {

      rows = Object.entries(labels).map(([key, label]) => ({
        metric: label,
        value: data.summary[key] ?? null,
        previous_value: data.previous?.[key],
        unit:
          key === 'contribution_margin'
            ? '%'
            : key === 'total_orders'
              ? 'orders'
              : 'INR',
      }))

      const format = (row, key) =>
        row[key] == null ? '—' : row.unit === 'INR'
          ? money(row[key])
          : row.unit === '%'
            ? percent(row[key])
            : number(row[key])

      columns = [
        { key: 'metric', label: 'Metric' },
        {
          key: 'value',
          label: 'Current period',
          render: row => format(row, 'value'),
        },
        {
          key: 'previous_value',
          label: 'Previous period',
          render: row => format(row, 'previous_value'),
        },
        { key: 'unit', label: 'Unit' },
      ]

    } else if (type === 'daily') {

      rows = data.trends

      columns = [
        { key: 'bucket', label: 'Date' },
        { key: 'total_orders', label: 'Orders' },
        moneyColumn('net_sales', 'Revenue'),
        moneyColumn('contribution_profit', 'Contribution'),
      ]

    } else if (type === 'channels') {

      rows = data.channels

      columns = [
        { key: 'channel_name', label: 'Channel' },
        { key: 'total_orders', label: 'Orders' },
        moneyColumn('net_sales', 'Net sales'),
        moneyColumn('total_commission', 'Commission'),
        moneyColumn('contribution_profit', 'Contribution'),
        {
          key: 'contribution_margin',
          label: 'Margin',
          render: row => percent(row.contribution_margin),
        },
      ]

    } else if (type === 'dishes') {

      rows = data.dishes

      columns = [
        { key: 'dish_name', label: 'Dish' },
        { key: 'units_sold', label: 'Units sold' },
        moneyColumn('net_sales', 'Revenue'),
        moneyColumn('total_food_cost', 'Food cost'),
        moneyColumn('contribution_profit', 'Contribution'),
      ]

    } else if (type === 'inventory') {

      rows = data

      columns = [
        { key: 'name', label: 'Ingredient' },
        { key: 'current_stock', label: 'Current stock' },
        { key: 'unit', label: 'Unit' },
        { key: 'reorder_level', label: 'Reorder level' },
        moneyColumn('cost_per_unit', 'Standard cost'),
        moneyColumn('stock_value', 'Stock value'),
        { key: 'stock_status', label: 'Stock status' },
        { key: 'is_active', label: 'Active' },
      ]

    } else if (type === 'wastage') {

      rows = data

      columns = [
        { key: 'created_at', label: 'Recorded at',
          render: row => dateTime(row.created_at) },
        { key: 'ingredient_name', label: 'Ingredient' },
        { key: 'quantity', label: 'Quantity' },
        { key: 'unit', label: 'Unit' },
        { key: 'reason', label: 'Reason' },
        moneyColumn('movement_cost', 'Wastage cost'),
      ]

    }
  }

  const chartData = !operational && data
    ? type === 'channels'
      ? data.channels.map(row => ({
          name: row.channel_name,
          revenue: row.net_sales,
          contribution: row.contribution_profit,
        }))
      : type === 'dishes'
        ? data.dishes.slice(0, 10).map(row => ({
            name: row.dish_name,
            revenue: row.net_sales,
            contribution: row.contribution_profit,
          }))
        : data.trends.map(row => ({
            name: row.bucket.slice(0, 10),
            revenue: row.net_sales,
            contribution: row.contribution_profit,
          }))
    : []

  const download = () => {

    const exportRows = rows.map(row => ({
      ...row,
      report_start:
        operational ? '' : data.period?.start_date,
      report_end:
        operational ? '' : data.period?.end_date,
      source_snapshot:
        operational ? '' : data.freshness?.source_snapshot_at,
    }))

    exportCsv(
      `foodpulse_${type}_${days}days.csv`,
      [
        ...columns.map(column => column.key),
        'report_start',
        'report_end',
        'source_snapshot',
      ],
      exportRows
    )
  }

  return (
    <div className="space-y-6">

      <div className="print:hidden">

        <PageHeader
          title="Business reports"
          description="Generate restaurant performance reports and export records."
          loading={loading}
          onRefresh={() => setRefresh(v => v + 1)}
        />

        <section className={`${panel} mt-6 flex flex-wrap gap-3`}>

          <select
            value={type}
            onChange={e => { setType(e.target.value); setRefresh(v => v + 1) }}
            className={control}
          >
            {reportTypes.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>

          <select
            value={days}
            disabled={type === 'inventory'}
            onChange={e => { setDays(Number(e.target.value)); setRefresh(v => v + 1) }}
            className={control}
          >
            <option value={1}>Today</option>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
          </select>

          <button
            disabled={loading || Boolean(error) || !rows.length}
            onClick={download}
            className={`${primary} flex items-center gap-2`}
          >
            <Download size={17} />
            Export CSV
          </button>

          <button
            disabled={loading || Boolean(error) || !data}
            onClick={() => window.print()}
            className={`${control} flex items-center gap-2`}
          >
            <Printer size={17} />
            Print report
          </button>

        </section>

      </div>

      <LoadState loading={loading} error={error}>

        {data && (
          <div id="printable-report" className="space-y-5">

            <section className={panel}>

              <h2 className="text-2xl font-bold">
                {reportTypes.find(r => r[0] === type)?.[1]}
              </h2>

              <p className="mt-2 text-sm text-slate-500">
                {operational
                  ? 'Operational PostgreSQL data'
                  : `Warehouse period: ${data.period.start_date} to ${data.period.end_date}`}
              </p>

              <p className="mt-1 text-xs text-slate-500">
                {type === 'inventory'
                  ? 'Current stock balances at retrieval'
                  : type === 'wastage'
                    ? `Recorded movements within the last ${days} calendar days`
                    : `Source snapshot: ${dateTime(data.freshness?.source_snapshot_at)}`}
              </p>

            </section>

            {!operational && (
              <StatGrid items={[
                {
                  label: 'Net sales',
                  value: money(data.summary.net_sales),
                },
                {
                  label: 'Contribution',
                  value: money(data.summary.contribution_profit),
                },
                {
                  label: 'Margin',
                  value: percent(data.summary.contribution_margin),
                },
                {
                  label: 'Completed orders',
                  value: number(data.summary.total_orders),
                },
              ]} />
            )}

            {chartData.length > 0 && (
              <section className={`${panel} print:hidden`}>

                <h3 className="font-semibold">
                  Revenue and contribution comparison
                </h3>

                <div className="mt-4 h-72">

                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>

                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                      <YAxis />
                      <Tooltip formatter={money} />

                      <Bar
                        dataKey="revenue"
                        name="Net sales"
                        fill="#2563eb"
                      />

                      <Bar
                        dataKey="contribution"
                        name="Contribution"
                        fill="#0d9488"
                      />

                    </BarChart>
                  </ResponsiveContainer>

                </div>

              </section>
            )}

            <section className={panel}>

              <DataTable rows={rows} columns={columns} />

            </section>

            {!operational && (
              <p className="text-xs text-slate-500">
                Contribution excludes fixed operating expenses,
                separate wastage and retained cancelled-order costs.
              </p>
            )}

          </div>
        )}

      </LoadState>

    </div>
  )
}
