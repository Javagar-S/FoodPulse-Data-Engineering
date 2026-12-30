import LiveStockAlerts from '../components/inventory/LiveStockAlerts'

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import {
  IndianRupee,
  TrendingUp,
  ShoppingBag,
  Percent,
  Utensils,
  Receipt,
  Wallet,
  Package,
  RefreshCw,
  AlertTriangle,
  Lightbulb,
  ArrowRight,
  X,
  LoaderCircle,
  FileUp,
  Trash2,
  Plus,
} from 'lucide-react'

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts'

import { analyticsApi } from '../api/analytics'

import DashboardFilters from '../components/common/DashboardFilters'
import KpiCard from '../components/common/KpiCard'
import OrderHeatmap from '../components/charts/OrderHeatmap'
import { defaultFilters } from '../utils/dashboardFilters'

import {
  money,
  number,
  percent,
  growth,
} from '../utils/format'

const COLORS = [
  '#0d9488',
  '#2563eb',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
]

const chartCard =
  'min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm'

export default function Dashboard() {
  const [filters, setFilters] = useState({
    ...defaultFilters,
  })

  const [compare, setCompare] = useState(true)
  const [requestResult, setRequestResult] = useState({
    key: null,
    data: null,
    error: '',
  })

  const [options, setOptions] = useState({
    channels: [],
    categories: [],
  })


  const [detail, setDetail] = useState(null)
  const [refresh, setRefresh] = useState(0)
  const [chartMetric, setChartMetric] = useState('revenue')

  const invalidDateRange =
    filters.period === 'custom' &&
    (
      !filters.start_date ||
      !filters.end_date ||
      filters.start_date > filters.end_date
    )

  const requestKey = JSON.stringify({
    filters,
    refresh,
  })

  const isCurrentRequest =
    requestResult.key === requestKey

  // Keep the last successful snapshot mounted while filters change.
  const data = requestResult.data
  const appliedFilters = requestResult.appliedFilters ?? filters
  const pending = !invalidDateRange && !isCurrentRequest
  const loading = pending && !data
  const refreshing = pending && Boolean(data)

  const error = invalidDateRange
    ? 'Select a valid custom date range.'
    : isCurrentRequest
      ? requestResult.error
      : ''

  useEffect(() => {
    if (invalidDateRange) {
      return
    }

    const controller = new AbortController()

    analyticsApi
      .getDashboard(filters, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return

        if (!result?.summary || !result?.previous || !result?.period ||
            !['trends', 'channels', 'dishes', 'insights'].every(
              key => Array.isArray(result[key])
            )) {
          throw new Error('Invalid dashboard response')
        }

        setRequestResult({
          key: requestKey,
          data: result,
          appliedFilters: { ...filters },
          error: '',
        })

        setOptions(result.filters ?? {
          channels: [],
          categories: [],
        })
      })
      .catch((err) => {
        if (controller.signal.aborted) return

        setRequestResult(old => ({
          ...old,
          key: requestKey,
          error:
            err.response?.data?.error ||
            err.message ||
            'Unable to retrieve dashboard analytics.',
        }))
      })

    return () => controller.abort()
  }, [filters, refresh, requestKey, invalidDateRange])

  const updateFilters = (next) => {
    setDetail(null)
    setFilters(next)
  }

  const selectChannel = (id) => {
    if (id == null || id === '') return
    updateFilters((old) => ({
      ...old,
      channel_id:
        String(old.channel_id) === String(id)
          ? ''
          : String(id),
    }))
  }

  const openDish = (dish) => {
    setDetail({
      title: dish.dish_name,
      rows: [
        ['Category', dish.category_name],
        ['Units sold', number(dish.units_sold)],
        ['Net sales', money(dish.net_sales)],
        ['Food cost', money(dish.total_food_cost)],
        ['Commission', money(dish.total_commission)],
        ['Packaging', money(dish.total_packaging_cost)],
        ['Contribution profit',
          money(dish.contribution_profit)],
        ['Contribution margin',
          percent(dish.contribution_margin)],
      ],
      link: '/menu',
    })
  }

  const summary = data?.summary
  const previous = data?.previous

  const metrics = summary ? [
    {
      key: 'net_sales',
      label: 'Net sales',
      icon: IndianRupee,
      format: money,
      link: '/sales',
    },
    {
      key: 'contribution_profit',
      label: 'Contribution profit',
      icon: TrendingUp,
      format: money,
      link: '/profitability',
    },
    {
      key: 'total_orders',
      label: 'Completed orders',
      icon: ShoppingBag,
      format: number,
      link: '/sales',
    },
    {
      key: 'contribution_margin',
      label: 'Contribution margin',
      icon: Percent,
      format: percent,
      link: '/profitability',
      ratio: true,
    },
    {
      key: 'average_order_value',
      label: 'Average order value',
      icon: Receipt,
      format: money,
      link: '/sales',
    },
    {
      key: 'total_food_cost',
      label: 'Food cost',
      icon: Utensils,
      format: money,
      link: '/menu',
    },
    {
      key: 'food_cost_percentage',
      label: 'Food cost ratio',
      icon: Percent,
      format: percent,
      ratio: true,
      lowerIsBetter: true,
      link: '/profitability',
    },
    {
      key: 'total_commission',
      label: 'Platform commissions',
      icon: Wallet,
      format: money,
      link: '/profitability',
    },
  ] : []

  const costs = summary ? [
    {
      name: 'Food cost',
      value: Number(summary.total_food_cost),
    },
    {
      name: 'Commission',
      value: Number(summary.total_commission),
    },
    {
      name: 'Packaging',
      value: Number(summary.total_packaging_cost),
    },
  ] : []

  const displayedChannel = appliedFilters.channel_id
    ? options.channels?.find(channel => String(channel.id ?? channel.channel_id) === String(appliedFilters.channel_id))?.name
      ?? data?.channels?.find(channel => String(channel.channel_id) === String(appliedFilters.channel_id))?.channel_name
      ?? `Channel #${appliedFilters.channel_id}`
    : 'All channels'
  const displayedCategory = appliedFilters.category
    ? String(appliedFilters.category)
    : 'All categories'

  const channelSales = (data?.channels || [])
    .filter((row) => row.net_sales > 0)

  return (
    <div className="space-y-6">

      {/* PAGE HEADER */}

      <div className="flex flex-wrap items-center justify-between gap-4">

        <div>
          <p className="text-xs font-semibold tracking-widest text-brand-700">
            BUSINESS INTELLIGENCE
          </p>

          <h1 className="mt-2 text-3xl font-bold">
            Restaurant overview
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Monitor performance and identify business opportunities.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setDetail(null)
            setRefresh((v) => v + 1)
          }}
          disabled={pending}
          className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm"
        >
          <RefreshCw
            size={16}
            className={pending ? 'animate-spin' : ''}
          />
          Refresh view
        </button>
      </div>

      {/* GLOBAL FILTERS */}

      <DashboardFilters
        filters={filters}
        setFilters={updateFilters}
        options={options}
        compare={compare}
        setCompare={setCompare}
      />

      {/* LOADING AND ERROR STATES */}

      {loading && (
        <div className="flex min-h-64 items-center justify-center gap-3">
          <LoaderCircle
            className="animate-spin text-brand-600"
          />
          Loading restaurant analytics...
        </div>
      )}

      {data && (
        <div className="flex min-h-10 flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs" role="status" aria-live="polite">
          {refreshing ? <><LoaderCircle size={16} className="animate-spin text-teal-600" /> Updating analytics… Showing previous results until the new data arrives.</>
            : error ? 'Showing last successful results. Requested filters have not been applied.'
            : 'Analytics up to date with the displayed warehouse snapshot.'}
          {filters.channel_id && (
            <button type="button" className="ml-auto rounded border px-2 py-1 text-brand-700" onClick={() => updateFilters(old => ({ ...old, channel_id: '' }))}>Clear channel filter</button>
          )}
        </div>
      )}

      {error && !loading && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-700">
          <p className="font-semibold">
            {data ? 'Unable to update analytics' : 'Analytics unavailable'}
          </p>
          <p className="mt-2 text-sm">{error}</p>
        </div>
      )}

      {data && (
        <>

          {/* DATA FRESHNESS */}

          <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-500">

            <span>
              Reporting period: {data.period.start_date}
              {' to '}
              {data.period.end_date}
              {' · '}{displayedChannel}{' · '}{displayedCategory}
              {' · '}{appliedFilters.group || 'daily'}
            </span>

            <span>
              Warehouse snapshot:{' '}
              {data.freshness?.source_snapshot_at && !Number.isNaN(new Date(data.freshness.source_snapshot_at).getTime())
                ? new Date(data.freshness.source_snapshot_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST'
                : 'Not reported'}
            </span>

          </div>

          {Number(summary.total_orders) === 0 && (
            <div className="rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
              No completed sales match the displayed filters.
            </div>
          )}

          {/* KPI CARDS */}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">

            {metrics.map((metric) => (
              <KpiCard
                key={metric.key}
                label={metric.label}
                value={metric.format(summary[metric.key])}
                icon={metric.icon}
                lowerIsBetter={metric.lowerIsBetter}
                change={
                  compare && !metric.ratio
                    ? growth(
                        summary[metric.key],
                        previous[metric.key]
                      )
                    : null
                }
                onClick={() =>
                  setDetail({
                    title: metric.label,
                    rows: [
                      [
                        'Selected period',
                        metric.format(summary[metric.key]),
                      ],
                      [
                        'Previous period',
                        metric.format(previous[metric.key]),
                      ],
                    ],
                    link: metric.link,
                  })
                }
              />
            ))}

          </div>

          {/* REVENUE AND CHANNEL DISTRIBUTION */}

          <div className="grid gap-5 xl:grid-cols-3">

            <section className={`${chartCard} xl:col-span-2`}>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold">
                    Business performance trend
                  </h2>
                  <p className="text-xs text-slate-500">
                    Select a plotted point to inspect its totals
                  </p>
                </div>

                <select
                  value={chartMetric}
                  onChange={(e) =>
                    setChartMetric(e.target.value)
                  }
                  className="rounded-lg border border-slate-200 p-2 text-sm"
                >
                  <option value="revenue">
                    Revenue and profit
                  </option>
                  <option value="orders">
                    Order volume
                  </option>
                </select>
              </div>

              <div className="mt-5 h-80">
                {data.trends.length ? (
                  <ResponsiveContainer
                    width="100%"
                    height="100%"
                  >
                    <AreaChart
                      data={data.trends}
                      margin={{
                        top: 10,
                        right: 15,
                        bottom: 5,
                        left: 10,
                      }}
                    >

                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                      />

                      <XAxis
                        dataKey="bucket"
                        tick={{ fontSize: 11 }}
                        tickFormatter={(value) =>
                          appliedFilters.group === 'hourly'
                            ? value.slice(11, 16)
                            : value.slice(0, 10)
                        }
                      />

                      <YAxis
                        tick={{ fontSize: 11 }}
                      />

                      <Tooltip
                        formatter={(value) =>
                          chartMetric === 'orders'
                            ? number(value)
                            : money(value)
                        }
                      />

                      <Legend />

                      {(
                        chartMetric === 'orders'
                          ? [
                              ['total_orders', 'Orders', '#0d9488'],
                            ]
                          : [
                              ['net_sales', 'Net sales', '#0d9488'],
                              ['contribution_profit', 'Contribution profit', '#2563eb'],
                            ]
                      ).map(([key, name, color]) => (
                        <Area
                          isAnimationActive={false}
                          key={key}
                          type="monotone"
                          dataKey={key}
                          name={name}
                          stroke={color}
                          fill={color}
                          fillOpacity={0.09}
                          strokeWidth={2}
                          activeDot={{
                            r: 6,
                            cursor: 'pointer',
                            onClick: (_, point) => {
                              const row =
                                point?.payload || point

                              if (!row?.bucket) return

                              setDetail({
                                title: row.bucket,
                                rows: [
                                  ['Net sales', money(row.net_sales)],
                                  ['Profit', money(row.contribution_profit)],
                                  ['Orders', number(row.total_orders)],
                                ],
                                link: '/sales',
                              })
                            },
                          }}
                        />
                      ))}

                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="py-20 text-center text-sm text-slate-400">
                    No sales for this period
                  </p>
                )}
              </div>
            </section>

            <section className={chartCard}>

              <h2 className="font-semibold">
                Revenue by channel
              </h2>

              <p className="text-xs text-slate-500">
                Click a channel to filter the dashboard
              </p>

              <div className="h-60">
                {channelSales.length ? (
                  <ResponsiveContainer
                    width="100%"
                    height="100%"
                  >
                    <PieChart>
                      <Pie
                        isAnimationActive={false}
                        data={channelSales}
                        dataKey="net_sales"
                        nameKey="channel_name"
                        innerRadius="55%"
                        outerRadius="80%"
                        onClick={(entry) =>
                          selectChannel(entry?.payload?.channel_id ?? entry?.channel_id)
                        }
                        style={{ cursor: 'pointer' }}
                      >
                        {channelSales.map((entry, index) => (
                          <Cell
                            key={entry.channel_id}
                            fill={COLORS[index % COLORS.length]}
                            opacity={
                              !appliedFilters.channel_id ||
                              String(entry.channel_id) ===
                                String(appliedFilters.channel_id)
                                ? 1
                                : 0.3
                            }
                          />
                        ))}
                      </Pie>
                      <Tooltip formatter={money} />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="py-20 text-center text-sm text-slate-400">
                    No positive channel sales
                  </p>
                )}
              </div>

              <div className="space-y-2">

                {data.channels.map((channel) => (
                  <button
                    type="button"
                    key={channel.channel_id}
                    onClick={() =>
                      selectChannel(channel.channel_id)
                    }
                    className="flex w-full justify-between rounded-lg p-2 text-sm hover:bg-slate-100"
                  >
                    <span>{channel.channel_name}</span>
                    <strong>{money(channel.net_sales)}</strong>
                  </button>
                ))}

              </div>
            </section>

          </div>

          {/* PROFITABILITY AND EXPENSES */}

          <div className="grid gap-5 xl:grid-cols-2">

            <section className={chartCard}>

              <h2 className="font-semibold">
                Channel profitability
              </h2>

              <p className="text-xs text-slate-500">
                Revenue does not always mean profitability
              </p>

              <div className="mt-5 h-72">

                <ResponsiveContainer
                  width="100%"
                  height="100%"
                >
                  <BarChart data={data.channels}>

                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                    />

                    <XAxis
                      dataKey="channel_name"
                      tick={{ fontSize: 11 }}
                    />

                    <YAxis tick={{ fontSize: 11 }} />

                    <Tooltip formatter={money} />
                    <Legend />

                    <Bar
                      isAnimationActive={false}
                      dataKey="net_sales"
                      name="Revenue"
                      fill="#94a3b8"
                      radius={[4, 4, 0, 0]}
                      onClick={(entry) =>
                        selectChannel(entry?.payload?.channel_id ?? entry?.channel_id)
                      }
                      cursor="pointer"
                    />

                    <Bar
                      isAnimationActive={false}
                      dataKey="contribution_profit"
                      name="Contribution profit"
                      fill="#0d9488"
                      radius={[4, 4, 0, 0]}
                      onClick={(entry) =>
                        selectChannel(entry?.payload?.channel_id ?? entry?.channel_id)
                      }
                      cursor="pointer"
                    />

                  </BarChart>
                </ResponsiveContainer>

              </div>
            </section>

            <section className={chartCard}>

              <h2 className="font-semibold">
                Where your revenue goes
              </h2>

              <p className="text-xs text-slate-500">
                Variable expense breakdown
              </p>

              <div className="mt-6 space-y-5">

                {costs.map((cost, index) => (
                  <button
                    type="button"
                    key={cost.name}
                    className="block w-full text-left"
                    onClick={() =>
                      setDetail({
                        title: cost.name,
                        rows: [
                          ['Amount', money(cost.value)],
                          [
                            'Share of net sales',
                            summary.net_sales > 0
                              ? percent(
                                  cost.value * 100 /
                                  summary.net_sales
                                )
                              : '—',
                          ],
                        ],
                        link: '/profitability',
                      })
                    }
                  >
                    <div className="flex justify-between text-sm">
                      <span>{cost.name}</span>
                      <strong>{money(cost.value)}</strong>
                    </div>

                    <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full"
                        style={{
                          backgroundColor: COLORS[index],
                          width: `${
                            summary.net_sales > 0
                              ? Math.max(
                                  0,
                                  Math.min(
                                    100,
                                    cost.value * 100 /
                                    summary.net_sales
                                  )
                                )
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </button>
                ))}

                <div className="rounded-xl bg-brand-50 p-4">
                  <p className="text-sm text-brand-700">
                    Remaining contribution profit
                  </p>

                  <p className="mt-2 text-2xl font-bold">
                    {money(summary.contribution_profit)}
                  </p>

                  <p className="text-xs text-slate-500">
                    Before rent, salaries and other fixed expenses
                  </p>
                </div>

              </div>
            </section>

          </div>

          {/* HOURLY HEATMAP */}

          <OrderHeatmap
            data={data.heatmap}
            onSelect={setDetail}
          />

          {/* DISH PERFORMANCE */}

          <section className={chartCard}>

            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-semibold">
                  Top contribution-generating dishes
                </h2>
                <p className="text-xs text-slate-500">
                  Click a dish to inspect its financial performance
                </p>
              </div>

              <Link
                to="/menu"
                className="flex items-center gap-1 text-sm text-brand-700"
              >
                View menu <ArrowRight size={15} />
              </Link>
            </div>

            <div className="mt-5 overflow-x-auto">
              <table className="w-full whitespace-nowrap text-left text-sm">

                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    {[
                      'Dish',
                      'Units sold',
                      'Net sales',
                      'Contribution',
                      'Margin',
                    ].map((heading) => (
                      <th
                        key={heading}
                        className="p-3 font-medium"
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>

                  {data.dishes.slice(0, 8).map((dish) => (
                    <tr
                      key={dish.menu_item_id}
                      className="border-b border-slate-100 hover:bg-slate-50"
                    >
                      <td className="p-3 font-medium">
                        <button
                          type="button"
                          onClick={() => openDish(dish)}
                          className="text-brand-700 hover:underline"
                        >
                          {dish.dish_name}
                        </button>
                      </td>

                      <td className="p-3">
                        {number(dish.units_sold)}
                      </td>

                      <td className="p-3">
                        {money(dish.net_sales)}
                      </td>

                      <td className={`p-3 font-medium ${
                        dish.contribution_profit < 0
                          ? 'text-red-600'
                          : 'text-green-600'
                      }`}>
                        {money(dish.contribution_profit)}
                      </td>

                      <td className="p-3">
                        {percent(dish.contribution_margin)}
                      </td>
                    </tr>
                  ))}

                </tbody>
              </table>

              {!data.dishes.length && (
                <p className="p-5 text-center text-slate-400">
                  No matching dish sales
                </p>
              )}
            </div>
          </section>

          {/* BUSINESS INSIGHTS */}

          <section className={chartCard}>

            <div className="flex items-center gap-2">
              <Lightbulb
                size={21}
                className="text-brand-600"
              />
              <h2 className="font-semibold">
                Actionable business insights
              </h2>
            </div>

            <div className="mt-5 grid gap-3 lg:grid-cols-2">

              {data.insights.map((insight) => (
                <Link
                  key={insight.title}
                  to={insight.link}
                  className="flex gap-3 rounded-xl border border-slate-200 p-4 hover:border-brand-500"
                >

                  <AlertTriangle
                    size={21}
                    className={
                      insight.type === 'positive'
                        ? 'text-green-600'
                        : insight.type === 'danger'
                          ? 'text-red-600'
                          : 'text-amber-600'
                    }
                  />

                  <div className="flex-1">
                    <p className="text-sm font-semibold">
                      {insight.title}
                    </p>
                    <p className="mt-2 text-sm text-slate-500">
                      {insight.message}
                    </p>
                  </div>

                  <ArrowRight size={17} />
                </Link>
              ))}

              {!data.insights.length && (
                <p className="text-sm text-slate-500">
                  No configured business insights were triggered
                  for this selection.
                </p>
              )}

            </div>
          </section>
        </>
      )}

      <LiveStockAlerts refresh={refresh} />
      {/* MANAGEMENT SHORTCUTS */}

      <section className={chartCard}>

        <h2 className="font-semibold">
          Restaurant management
        </h2>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">

          {[
            { title: 'New Sale', icon: Plus, link: '/sales?action=new' },
            { title: 'Inventory', icon: Package, link: '/inventory' },
            { title: 'Record wastage', icon: Trash2, link: '/wastage?action=wastage' },
            { title: 'Import data', icon: FileUp, link: '/imports' },
          ].map((action) => {
            const Icon = action.icon

            return (
              <Link
                key={action.title}
                to={action.link}
                className="flex items-center gap-3 rounded-lg border border-slate-200 p-4 text-sm hover:border-brand-500"
              >
                <Icon
                  size={20}
                  className="text-brand-600"
                />
                {action.title}
              </Link>
            )
          })}

        </div>
      </section>

      {/* CLICKABLE DETAIL DRAWER */}

      {detail && (
        <div className="fixed inset-0 z-50">

          <button
            type="button"
            aria-label="Close details"
            onClick={() => setDetail(null)}
            className="absolute inset-0 bg-black/40"
          />

          <aside
            role="dialog"
            aria-label={detail.title}
            className="absolute right-0 top-0 h-full w-full max-w-md overflow-y-auto bg-white p-6 shadow-xl"
          >

            <div className="flex items-center justify-between">

              <h2 className="text-xl font-bold">
                {detail.title}
              </h2>

              <button
                type="button"
                aria-label="Close"
                onClick={() => setDetail(null)}
              >
                <X size={23} />
              </button>

            </div>

            <div className="mt-6 divide-y">

              {detail.rows.map(([label, value]) => (
                <div
                  key={label}
                  className="flex justify-between gap-4 py-4 text-sm"
                >
                  <span className="text-slate-500">
                    {label}
                  </span>
                  <strong>{value}</strong>
                </div>
              ))}

            </div>

            {detail.link && (
              <Link
                to={detail.link}
                className="mt-6 block rounded-lg bg-brand-600 p-3 text-center text-sm font-medium text-white"
              >
                Explore related module
              </Link>
            )}

          </aside>
        </div>
      )}

    </div>
  )
}

