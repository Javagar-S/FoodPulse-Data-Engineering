import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  IndianRupee, TrendingUp, Percent, Wallet, Utensils, Package,
  AlertTriangle, RefreshCw, LoaderCircle,
} from 'lucide-react'
import {
  ResponsiveContainer, BarChart, Bar, AreaChart, Area, XAxis, YAxis,
  Tooltip, CartesianGrid, ReferenceLine, Cell, Legend,
} from 'recharts'
import { analyticsApi } from '../api/analytics'
import DashboardFilters from '../components/common/DashboardFilters'
import { defaultFilters } from '../utils/dashboardFilters'
import KpiCard from '../components/common/KpiCard'
import Drawer from '../components/common/Drawer'
import ProfitWaterfall from '../components/profitability/ProfitWaterfall'
import ProfitSimulator from '../components/profitability/ProfitSimulator'
import { money, percent, growth, number } from '../utils/format'
import { amount, finite, ratio, normalizeProfitFilters, dateError } from '../utils/profitabilityMath'

const card = 'min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm'
const control = 'rounded-lg border border-slate-200 bg-white p-3 text-sm'
const emptyOptions = { channels: [], categories: [] }
const metricDefs = [
  ['net_sales', 'Net sales', IndianRupee, money],
  ['contribution_profit', 'Contribution profit', TrendingUp, money],
  ['contribution_margin', 'Contribution margin', Percent, percent, true],
  ['total_food_cost', 'Food cost', Utensils, money],
  ['food_cost_percentage', 'Food cost ratio', Percent, percent, true],
  ['total_commission', 'Platform commissions', Wallet, money],
  ['total_packaging_cost', 'Packaging expenses', Package, money],
]

function validateResponse(raw) {
  if (!raw || !raw.summary || !raw.previous || !raw.period) throw new Error('Executive analytics response does not contain the required summary and period.')
  for (const key of ['trends', 'channels', 'dishes', 'insights']) {
    if (!Array.isArray(raw[key])) throw new Error('Executive analytics response is missing ' + key + '.')
  }
  for (const key of ['gross_sales', 'total_discounts', 'total_orders', 'net_sales', 'total_food_cost', 'total_commission', 'total_packaging_cost', 'contribution_profit']) {
    if (finite(raw.summary[key]) == null) throw new Error('Executive analytics response has an invalid ' + key + '.')
  }
  return raw
}

function todayInIndia() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const get = type => parts.find(part => part.type === type)?.value
  return get('year') + '-' + get('month') + '-' + get('day')
}

function snapshotLabel(value) {
  if (!value) return 'Not reported'
  const date = new Date(value)
  return Number.isNaN(date.valueOf()) ? 'Not reported' : date.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST'
}

function pointChange(current, previous) {
  const a = finite(current)
  const b = finite(previous)
  return a == null || b == null ? '—' : (a - b).toFixed(2) + ' pts'
}

function DetailRows({ rows }) {
  return <div className="space-y-3">{rows.map(([label, value]) => (
    <div key={label} className="flex justify-between gap-3 border-b border-slate-100 pb-3 text-sm">
      <span className="text-slate-500">{label}</span><strong className="text-right">{value}</strong>
    </div>
  ))}</div>
}

function Table({ headings, children }) {
  return <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm">
    <thead className="bg-slate-50"><tr>{headings.map(h => <th key={h} scope="col" className="p-3 font-medium text-slate-600">{h}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table></div>
}

export default function Profitability() {
  const [filters, changeFilters] = useState({ ...defaultFilters })
  const [compare, setCompare] = useState(true)
  const [result, setResult] = useState(null)
  const [options, setOptions] = useState(emptyOptions)
  const [refresh, setRefresh] = useState(0)
  const [detail, setDetail] = useState(null)
  const [search, setSearch] = useState('')
  const [dishFilter, setDishFilter] = useState('all')
  const [sort, setSort] = useState('profit_desc')

  const invalidDateRange = dateError(filters, todayInIndia())
  const requestKey = JSON.stringify({ filters, refresh })
  const current = result?.key === requestKey
  // Keep the last successful response mounted during subsequent requests.
  const data = result?.data ?? null
  const appliedFilters = result?.appliedFilters ?? filters
  const pending = !invalidDateRange && !current
  const loading = pending && !data
  const refreshing = pending && Boolean(data)
  const error = invalidDateRange || (current ? result?.error : '')
  const showingPrevious = Boolean(data) && (pending || Boolean(error))
  const appliedChannel = data?.channels.find(channel =>
    String(channel.channel_id) === String(appliedFilters.channel_id)
  )
  const appliedChannelLabel = appliedFilters.channel_id
    ? appliedChannel?.channel_name || `Channel #${appliedFilters.channel_id}`
    : 'All channels' 

  useEffect(() => {
    if (invalidDateRange) return
    const controller = new AbortController()
    analyticsApi.getDashboard(normalizeProfitFilters(filters), controller.signal)
      .then(raw => {
        if (controller.signal.aborted) return
        const response = validateResponse(raw)
        setResult({ key: requestKey, data: response, appliedFilters: { ...filters }, error: '' })
        setDetail(null)
        setOptions({
          channels: Array.isArray(response.filters?.channels) ? response.filters.channels : [],
          categories: Array.isArray(response.filters?.categories) ? response.filters.categories : [],
        })
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          setResult(old => ({
            ...old,
            key: requestKey,
            error: err.response?.data?.error || err.response?.data?.msg || err.message || 'Unable to load profitability analytics.',
          }))
        }
      })
    return () => controller.abort()
  }, [filters, requestKey, invalidDateRange])

  const setFilters = update => {
    setDetail(null)
    changeFilters(old => normalizeProfitFilters(typeof update === 'function' ? update(old) : update))
  }
  const selectChannel = id => {
    if (id == null) return
    setFilters(old => ({ ...old, channel_id: String(old.channel_id) === String(id) ? '' : String(id) }))
  }
  const inspect = (title, rows, extra = {}) => setDetail({ title, rows, ...extra })
  const summary = data?.summary
  const previous = data?.previous
  const dishes = data?.dishes || []
  const channels = data?.channels || []
  const negativeDishes = dishes.filter(dish => finite(dish.contribution_profit) != null && amount(dish.contribution_profit) < 0)
  const visibleDishes = dishes.filter(dish =>
    String(dish.dish_name || '').toLowerCase().includes(search.toLowerCase()) &&
    (dishFilter === 'all' || (dishFilter === 'loss' && finite(dish.contribution_profit) != null && amount(dish.contribution_profit) < 0) ||
    (dishFilter === 'low_margin' && finite(dish.contribution_margin) != null && amount(dish.contribution_margin) < 20))
  ).sort((a, b) => {
    if (sort === 'profit_asc') return amount(a.contribution_profit) - amount(b.contribution_profit)
    if (sort === 'revenue') return amount(b.net_sales) - amount(a.net_sales)
    if (sort === 'margin') return (finite(a.contribution_margin) ?? Infinity) - (finite(b.contribution_margin) ?? Infinity)
    return amount(b.contribution_profit) - amount(a.contribution_profit)
  })
  const costRows = summary ? [
    { name: 'Food cost', value: amount(summary.total_food_cost), color: '#d97706' },
    { name: 'Commission', value: amount(summary.total_commission), color: '#dc2626' },
    { name: 'Packaging', value: amount(summary.total_packaging_cost), color: '#64748b' },
  ] : []
  const totalVariableCost = costRows.reduce((sum, row) => sum + row.value, 0)
  const inspectLosses = () => {
    setSearch('')
    setDishFilter('loss')
    document.getElementById('dish-profitability')?.scrollIntoView({ behavior: 'smooth' })
  }
  const inspectDish = dish => inspect(dish.dish_name, [
    ['Units sold', number(dish.units_sold)], ['Net sales', money(dish.net_sales)],
    ['Food cost', money(dish.total_food_cost)], ['Commission', money(dish.total_commission)],
    ['Packaging', money(dish.total_packaging_cost)], ['Contribution profit', money(dish.contribution_profit)],
    ['Contribution per unit', money(amount(dish.units_sold) > 0 ? amount(dish.contribution_profit) / amount(dish.units_sold) : null)],
    ['Contribution margin', percent(dish.contribution_margin)],
  ], { link: '/menu', linkLabel: 'Review menu and recipe costs' })
  const inspectChannel = channel => inspect(channel.channel_name, [
    ['Orders', number(channel.total_orders)], ['Net sales', money(channel.net_sales)],
    ['Food cost', money(channel.total_food_cost)], ['Commission', money(channel.total_commission)],
    ['Packaging', money(channel.total_packaging_cost)], ['Contribution profit', money(channel.contribution_profit)],
    ['Contribution margin', percent(channel.contribution_margin)],
  ], { channelId: channel.channel_id })

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="text-3xl font-bold">Profitability analysis</h1><p className="mt-2 text-sm text-slate-500">Understand costs, margins and profit opportunities.</p></div>
        <button type="button" disabled={pending || Boolean(invalidDateRange)} onClick={() => { setDetail(null); setRefresh(v => v + 1) }}
          className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm disabled:opacity-50"><RefreshCw size={17} className={pending ? 'animate-spin' : ''} /> {pending ? 'Updating…' : 'Refresh'}</button>
      </header>
      <DashboardFilters filters={filters} setFilters={setFilters} options={options} compare={compare} setCompare={setCompare} />
      {/* A reserved status row avoids shifting charts during refreshes. */}
      <div className="min-h-12 space-y-2" aria-live="polite">
        {refreshing && <div role="status" className="flex items-center gap-2 text-sm text-teal-700">
          <LoaderCircle size={16} className="animate-spin" /> Updating analytics… Showing previous results until the request completes.
        </div>}
        {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}{data ? ' Previous successful results are still displayed.' : ''}
        </div>}
        {data && <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>Displayed channel: <strong>{appliedChannelLabel}</strong></span>
          {showingPrevious && <span className="text-amber-700"> · Previous results</span>}
          {filters.channel_id && <button type="button" className="ml-auto rounded border px-2 py-1 text-teal-700" onClick={() => setFilters(old => ({ ...old, channel_id: '' }))}>Clear channel filter</button>}
        </div>}
      </div>
      {loading && <div role="status" className="flex justify-center gap-3 py-20 text-slate-500"><LoaderCircle className="animate-spin text-brand-600" /> Loading profitability data...</div>}
      {data && <>
          <p className="text-xs text-slate-500">Reporting period: {data.period.start_date} to {data.period.end_date} · Warehouse snapshot: {snapshotLabel(data.freshness?.source_snapshot_at)}</p>
          {amount(summary.total_orders) === 0 && <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-800">No completed sales match these filters.</p>}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {metricDefs.map(([key, label, icon, format, isRatio]) => (
              <KpiCard key={key} label={label} icon={icon} value={format(summary[key])}
                change={compare && ['net_sales', 'contribution_profit'].includes(key) ? growth(summary[key], previous[key]) : null}
                onClick={() => inspect(label, [
                  ['Current period', format(summary[key])],
                  ...(compare ? [
                    ['Previous period', format(previous[key])],
                    ...(isRatio ? [['Percentage point change', pointChange(summary[key], previous[key])]] : []),
                  ] : []),
                ])} />
            ))}
            <button type="button" onClick={inspectLosses} className={card + ' text-left hover:border-red-400'}>
              <p className="text-sm text-slate-500">Negative-contribution dishes</p>
              <p className="mt-4 text-2xl font-bold text-red-600">{negativeDishes.length}</p>
              <p className="mt-3 text-xs text-slate-500">Click to investigate</p>
            </button>
          </div>
          {compare && <section className={card}>
            <h2 className="font-semibold">Previous-period comparison</h2>
            <p className="mt-1 text-xs text-slate-500">{data.period.previous_start_date} to {data.period.previous_end_date} versus selected period</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              {[
                ['Net sales change', money(amount(summary.net_sales) - amount(previous.net_sales))],
                ['Contribution change', money(amount(summary.contribution_profit) - amount(previous.contribution_profit))],
                ['Margin change', pointChange(summary.contribution_margin, previous.contribution_margin)],
              ].map(([label, value]) => <div key={label} className="rounded-lg bg-slate-50 p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-xl font-semibold">{value}</p></div>)}
            </div>
            {amount(previous.total_orders) === 0 && <p className="mt-3 text-xs text-slate-500">No completed sales in the previous period; percentage growth is unavailable from a zero baseline.</p>}
          </section>}
          <ProfitWaterfall summary={summary} onSelect={step => inspect(step.name, [['Amount', money(step.amount)], ['Starting balance', money(step.start)], ['Ending balance', money(step.end)]])} />
          <section className={card}>
            <h2 className="font-semibold">Variable expense distribution</h2>
            <p className="mt-1 text-xs text-slate-500">Total recorded variable costs: {money(totalVariableCost)}</p>
            <div className="mt-5 space-y-4">
              {costRows.map(row => {
                const share = ratio(row.value, totalVariableCost)
                return <button type="button" key={row.name} className="block w-full rounded text-left focus-visible:outline-2 focus-visible:outline-teal-600" onClick={() => inspect(row.name, [['Recorded expense', money(row.value)], ['Share of variable cost', percent(share)], ['Share of net sales', percent(ratio(row.value, summary.net_sales))]])}>
                  <div className="flex justify-between gap-3 text-sm"><span>{row.name}</span><strong>{money(row.value)}</strong></div>
                  <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: Math.min(100, Math.max(0, share ?? 0)) + '%', backgroundColor: row.color }} /></div>
                  <p className="mt-1 text-xs text-slate-500">{percent(share)} of variable expenses</p>
                </button>
              })}
            </div>
          </section>
          <section className={card}>
            <h2 className="font-semibold">Revenue and contribution trend</h2>
            {!data.trends.length ? <p className="mt-5 text-sm text-slate-500">No sales trend for this period.</p> : <div className="mt-5 h-80">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.trends.map(row => ({ ...row, net_sales: finite(row.net_sales), contribution_profit: finite(row.contribution_profit) }))}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="bucket" tick={{ fontSize: 11 }} tickFormatter={value => String(value).slice(appliedFilters.group === 'hourly' ? 5 : 0, appliedFilters.group === 'hourly' ? 16 : 10)} />
                  <YAxis tick={{ fontSize: 11 }} /><Tooltip formatter={money} /><Legend /><ReferenceLine y={0} stroke="#64748b" />
                  <Area isAnimationActive={false} dataKey="net_sales" name="Net sales" stroke="#2563eb" fill="#2563eb" fillOpacity={0.08} />
                  <Area isAnimationActive={false} dataKey="contribution_profit" name="Contribution profit" stroke="#0d9488" fill="#0d9488" fillOpacity={0.15} />
                </AreaChart>
              </ResponsiveContainer>
            </div>}
          </section>
          <section className={card}>
            <h2 className="font-semibold">Channel profitability comparison</h2>
            <p className="mt-1 text-xs text-slate-500">All channels with recorded sales remain visible for comparison. Click a bar or use its table action to filter the page.</p>
            {channels.length ? <>
              <div className="mt-5 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={channels.map(channel => ({ ...channel, contribution_margin: finite(channel.contribution_margin) }))}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="channel_name" tick={{ fontSize: 12 }} />
                    <YAxis tickFormatter={value => value + '%'} /><Tooltip formatter={percent} /><ReferenceLine y={0} stroke="#64748b" />
                    <Bar isAnimationActive={false} dataKey="contribution_margin" name="Contribution margin" cursor="pointer" onClick={entry => selectChannel(entry?.payload?.channel_id ?? entry?.channel_id)}>
                      {channels.map(channel => <Cell key={channel.channel_id} fill={amount(channel.contribution_margin) < 0 ? '#dc2626' : '#0d9488'} opacity={!filters.channel_id || String(channel.channel_id) === String(filters.channel_id) ? 1 : 0.3} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <Table headings={['Channel', 'Net sales', 'Commission', 'Contribution', 'Margin', 'Filter']}>
                {channels.map(channel => <tr key={channel.channel_id} className="border-b border-slate-100">
                  <td className="p-3"><button type="button" onClick={() => inspectChannel(channel)} className="font-medium text-brand-700">{channel.channel_name}</button></td>
                  <td className="p-3">{money(channel.net_sales)}</td><td className="p-3">{money(channel.total_commission)}</td>
                  <td className="p-3">{money(channel.contribution_profit)}</td><td className="p-3">{percent(channel.contribution_margin)}</td>
                  <td className="p-3"><button type="button" className="rounded border border-slate-200 px-3 py-1 text-brand-700" onClick={() => selectChannel(channel.channel_id)}>{String(filters.channel_id) === String(channel.channel_id) ? 'Clear filter' : 'Filter'}</button></td>
                </tr>)}
              </Table>
            </> : <p className="mt-5 text-sm text-slate-500">No channel sales for this period.</p>}
          </section>
          <section id="dish-profitability" className={card}>
            <h2 className="font-semibold">Dish profitability investigation</h2>
            <div className="my-5 flex flex-wrap gap-3">
              <input aria-label="Search dish" placeholder="Search dish..." className={control} value={search} onChange={e => setSearch(e.target.value)} />
              <select aria-label="Profitability filter" className={control} value={dishFilter} onChange={e => setDishFilter(e.target.value)}>
                <option value="all">All dishes</option><option value="loss">Negative contribution</option><option value="low_margin">Margin below 20%</option>
              </select>
              <select aria-label="Sort dishes" className={control} value={sort} onChange={e => setSort(e.target.value)}>
                <option value="profit_desc">Highest contribution</option><option value="profit_asc">Lowest contribution</option><option value="revenue">Highest revenue</option><option value="margin">Lowest margin</option>
              </select>
            </div>
            <Table headings={['Dish', 'Quantity', 'Revenue', 'Food cost', 'Contribution', 'Margin']}>
              {visibleDishes.map(dish => <tr key={dish.menu_item_id} className="border-b border-slate-100 hover:bg-slate-50">
                <td className="p-3"><button type="button" onClick={() => inspectDish(dish)} className="font-medium text-brand-700">{dish.dish_name}</button></td>
                <td className="p-3">{number(dish.units_sold)}</td><td className="p-3">{money(dish.net_sales)}</td><td className="p-3">{money(dish.total_food_cost)}</td>
                <td className={'p-3 font-semibold ' + (amount(dish.contribution_profit) < 0 ? 'text-red-600' : 'text-green-700')}>{money(dish.contribution_profit)}</td><td className="p-3">{percent(dish.contribution_margin)}</td>
              </tr>)}
            </Table>
            {!visibleDishes.length && <p className="py-8 text-center text-sm text-slate-500">No dishes match this selection.</p>}
            <p className="mt-3 text-xs text-slate-500">20% is an initial review threshold, not a universal industry benchmark.</p>
          </section>
          <section className={card}>
            <h2 className="font-semibold">Profit improvement opportunities</h2>
            <div className="mt-4 space-y-3">
              {negativeDishes.length > 0 && <button type="button" onClick={inspectLosses} className="flex w-full gap-3 rounded-lg border border-slate-200 p-4 text-left"><AlertTriangle className="shrink-0 text-red-600" /><div><p className="font-medium">Review negative-contribution dishes</p><p className="mt-1 text-sm text-slate-500">{negativeDishes.length} dishes recorded negative contribution for this selection.</p></div></button>}
              {data.insights.map((insight, i) => <Link key={insight.title + i} to={['/sales', '/menu', '/profitability', '/inventory', '/wastage'].includes(insight.link) ? insight.link : '/dashboard'} className="block rounded-lg border border-slate-200 p-4 hover:border-brand-500"><p className="font-medium">{insight.title}</p><p className="mt-1 text-sm text-slate-500">{insight.message}</p></Link>)}
              {!data.insights.length && !negativeDishes.length && <p className="text-sm text-slate-500">No configured profitability rules were triggered.</p>}
              <Link to="/wastage" className="block rounded-lg border border-slate-200 p-4 hover:border-brand-500"><p className="font-medium">Review ingredient wastage</p><p className="mt-1 text-sm text-slate-500">Investigate operational losses separately from recorded order contribution.</p></Link>
            </div>
          </section>
          <ProfitSimulator dishes={dishes} />
          <p className="text-xs leading-relaxed text-slate-500">Completed-order contribution includes recorded variable expenses. It excludes fixed expenses, separately recorded wastage and retained costs of cancelled or refunded orders. This is not a complete profit and loss statement.</p>
        </>}
      <Drawer title={detail?.title || 'Financial details'} open={Boolean(detail) && Boolean(data)} onClose={() => setDetail(null)}>
        {detail && <div className="space-y-5">
          {showingPrevious && <p className="text-xs text-amber-700">These details are from the previous successful response.</p>}
          <DetailRows rows={detail.rows} />
          {detail.channelId != null && <button type="button" className="w-full rounded-lg bg-brand-600 p-3 text-white" onClick={() => selectChannel(detail.channelId)}>Toggle filter by this channel</button>}
          {detail.link && <Link to={detail.link} className="block rounded-lg border border-slate-200 p-3 text-center text-brand-700">{detail.linkLabel}</Link>}
        </div>}
      </Drawer>
    </div>
  )
}
