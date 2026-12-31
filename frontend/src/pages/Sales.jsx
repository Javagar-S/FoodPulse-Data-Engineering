import { useTablePreferences, TableControls, TableBody, TablePager } from '../components/common/AdaptiveTable'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import EditSaleForm from '../components/sales/EditSaleForm'
import OrderHistory from '../components/sales/OrderHistory'

import CancelSaleForm from '../components/sales/CancelSaleForm'

import {
  Plus,
  RefreshCw,
  Search,
  Eye,
  ShoppingCart,
  IndianRupee,
  Wallet,
  TrendingUp,
  LoaderCircle,
  AlertCircle,
} from 'lucide-react'

import {
  ResponsiveContainer,
  BarChart,
  LineChart,
  Line,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts'

import { salesApi } from '../api/sales'
import Drawer from '../components/common/Drawer'
import SaleForm from '../components/sales/SaleForm'

import {
  money,
  number,
  percent,
} from '../utils/format'

const salesHeadings = ['Order', 'Date & Time', 'Channel', 'Recorded Net Sales', 'Recorded Food Cost', 'Recorded Profit', 'Recorded Margin', 'Status', 'Action']
const requiredColumns = ['Order', 'Action']

const inputClass =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-500'

function errorMessage(error) {
  return (
    error.response?.data?.message ||
    error.message ||
    'Something went wrong'
  )
}

function formatDate(value) {
  if (!value) return '—'

  return new Date(value).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function SalesMetric({
  title,
  value,
  icon: Icon,
  description,
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">

      <div className="flex items-center justify-between">

        <p className="text-sm font-medium text-slate-500">
          {title}
        </p>

        <div className="rounded-lg bg-teal-50 p-2 text-teal-700">
          <Icon size={20} />
        </div>

      </div>

      <p className="mt-3 text-2xl font-bold text-slate-900">
        {value}
      </p>

      <p className="mt-2 text-xs text-slate-500">
        {description}
      </p>

    </div>
  )
}

export default function Sales() {

  const [searchParams, setSearchParams] =
    useSearchParams()
  const [statusFilter, setStatusFilter] =
    useState('COMPLETED')

  const [search, setSearch] = useState('')
  const [channel, setChannel] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')

  const [page, setPage] = useState(1)
  const tablePrefs = useTablePreferences('sales-transactions', 10)
  const pageSize = tablePrefs.size
  const [refresh, setRefresh] = useState(0)

  const [result, setResult] = useState(null)
  const [summaryResult, setSummaryResult] = useState(null)
  const [lookups, setLookups] = useState(null)

  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const [detailId, setDetailId] = useState(null)
  const [detailResult, setDetailResult] =
    useState(null)

  const newSaleOpen =
    searchParams.get('action') === 'new'

  const invalidRange = Boolean(
    startDate &&
    endDate &&
    startDate > endDate
  )

  const requestKey = JSON.stringify([
    page,
    pageSize,
    channel,
    startDate,
    endDate,
    statusFilter,
    refresh,
  ])

  // Analytics request is independent of transaction pagination.
  const summaryKey = JSON.stringify([channel, startDate, endDate, statusFilter, refresh])
  useEffect(() => {
    if (invalidRange) return
    const controller = new AbortController()
    const params = { status: statusFilter }
    if (channel) params.channel = channel
    if (startDate) params.start_date = startDate
    if (endDate) params.end_date = endDate
    salesApi.getSummary(params, controller.signal)
      .then(response => {
        if (controller.signal.aborted) return
        const data = response.data
        if (!data || !Array.isArray(data.channels) || !Array.isArray(data.trends)) {
          throw new Error('Invalid sales summary response')
        }
        setSummaryResult({ key: summaryKey, data, error: '' })
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          setSummaryResult(old => ({ ...old, key: summaryKey, error: errorMessage(error) }))
        }
      })
    return () => controller.abort()
  }, [channel, startDate, endDate, statusFilter, refresh, summaryKey, invalidRange])

  const summary = summaryResult?.data
  const summaryPending = !invalidRange && summaryResult?.key !== summaryKey
  const summaryError = summaryResult?.key === summaryKey ? summaryResult?.error : ''

  // Load menu items and sales channels

  useEffect(() => {

    let active = true

    Promise.all([
      salesApi.getMenu(),
      salesApi.getChannels(),
    ])
      .then(([menuResponse, channelResponse]) => {

        if (!active) return

        setLookups({
          menu: menuResponse.data,
          channels: channelResponse.data,
          error: '',
        })

      })
      .catch((error) => {

        if (active) {
          setLookups({
            menu: [],
            channels: [],
            error: errorMessage(error),
          })
        }

      })

    return () => {
      active = false
    }

  }, [refresh])

  // Load transactions with server-side pagination

  useEffect(() => {

    if (invalidRange) return

    let active = true

    const params = {
      page,
      limit: pageSize,
      status: statusFilter,
    }

    if (channel) {
      params.channel = channel
    }

    if (startDate) {
      params.start_date = startDate
    }

    if (endDate) {
      params.end_date = endDate
    }

    salesApi.getOrders(params)
      .then((response) => {

        if (!active) return

        setResult({
          key: requestKey,
          orders: response.data,
          pagination: response.pagination,
          error: '',
        })

      })
      .catch((error) => {

        if (!active) return

        setResult({
          key: requestKey,
          orders: [],
          pagination: null,
          error: errorMessage(error),
        })

      })

    return () => {
      active = false
    }

  }, [
    page,
    pageSize,
    channel,
    startDate,
    endDate,
    statusFilter,
    requestKey,
    invalidRange,
  ])

  // Load individual transaction details

  useEffect(() => {

    if (detailId === null) return

    let active = true

    salesApi.getOrder(detailId)
      .then((response) => {

        if (active) {
          setDetailResult({
            id: detailId,
            order: response.data,
            error: '',
          })
        }

      })
      .catch((error) => {

        if (active) {
          setDetailResult({
            id: detailId,
            order: null,
            error: errorMessage(error),
          })
        }

      })

    return () => {
      active = false
    }

  }, [detailId])

  const loading =
    !invalidRange && result?.key !== requestKey

  const ready =
    !invalidRange &&
    !loading &&
    !result?.error

  const orders = ready
    ? result?.orders ?? []
    : []

  const pagination = ready
    ? result?.pagination
    : null

  const menu = lookups?.menu ?? []
  const channels = lookups?.channels ?? []

  const totalOrders = pagination?.total_orders ?? 0

  // Search only the currently loaded page

  const query = search.trim().toLowerCase()

  const visibleOrders = orders.filter((order) =>

    [
      order.id,
      order.external_order_id,
      order.channel,
      order.order_type,
      order.status,
    ].some((value) =>
      String(value ?? '')
        .toLowerCase()
        .includes(query)
    )

  )

  const [managementMode, setManagementMode] =
  useState('view')

  const modificationSaved = () => {

  setDetailId(null)

  setDetailResult(null)

  setManagementMode('view')

  setNotice(
    'Order updated successfully. Changes are saved in the activity history.'
  )

  setPage(1)

  setRefresh((value) => value + 1)

}

  const chartData = (summary?.channels ?? []).map(row => ({
    ...row, sales: Number(row.sales), profit: Number(row.profit),
  }))
  const trendData = (summary?.trends ?? []).map(row => ({
    ...row, sales: Number(row.sales), profit: Number(row.profit),
  }))

  const openNewSale = () => {
    setNotice('')
    setSearchParams({ action: 'new' })
  }

  const closeNewSale = () => {
    setSearchParams({})
  }

  const saleSaved = () => {

    closeNewSale()

    setNotice('Sale recorded successfully.')

    setPage(1)
    setSearch('')
    setChannel('')
    setStatusFilter('COMPLETED')
    setStartDate('')
    setEndDate('')

    setRefresh((value) => value + 1)

  }

  const changeChannel = (value) => {
    setChannel(value)
    setPage(1)
  }

  const clearFilters = () => {

    setSearch('')
    setChannel('')
    setStatusFilter('COMPLETED')
    setStartDate('')
    setEndDate('')
    setPage(1)

  }

  const openDetail = (id) => {

  setManagementMode('view')

  setDetailResult(null)

  setDetailId(id)

}

  const detailLoading =
    detailId !== null &&
    detailResult?.id !== detailId

  const detail = !detailLoading
    ? detailResult?.order
    : null

  return (

    <div className="space-y-6">

      {/* Page header */}

      <div className="flex flex-wrap items-center justify-between gap-4">

        <div>

          <h1 className="text-2xl font-bold text-slate-900">
            Sales Management
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Record sales, inspect transactions and analyze profitability.
          </p>

        </div>

        <div className="flex gap-3">

          <button type="button"
            onClick={() => setRefresh((v) => v + 1)}
            className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium"
          >
            <RefreshCw size={16} />
            Refresh
          </button>

          <button type="button"
            onClick={openNewSale}
            className="flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700"
          >
            <Plus size={18} />
            New Sale
          </button>

        </div>

      </div>

      {notice && (

        <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700">
          {notice}
        </div>

      )}

      {/* Business filters */}

      <section className="rounded-xl border border-slate-200 bg-white p-5">

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">

          <label className="space-y-2">
            <span className="block text-sm font-medium">
              Order Status
            </span>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value)
                setPage(1)
              }}
              className={inputClass}
            >
              <option value="COMPLETED">Completed</option>
              <option value="ALL">All Transactions</option>
              <option value="PENDING">Pending</option>
              <option value="CANCELLED">Cancelled</option>
              <option value="REFUNDED">Refunded</option>
            </select>
          </label>

          <label className="space-y-2">

            <span className="block text-sm font-medium">
              Sales channel
            </span>

            <select
              value={channel}
              onChange={(e) =>
                changeChannel(e.target.value)
              }
              className={inputClass}
            >

              <option value="">All Channels</option>

              {channels.map((item) => (

                <option
                  key={item.id}
                  value={item.code}
                >
                  {item.name}
                </option>

              ))}

            </select>

          </label>

          <label className="space-y-2">

            <span className="block text-sm font-medium">
              Start date
            </span>

            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value)
                setPage(1)
              }}
              className={inputClass}
            />

          </label>

          <label className="space-y-2">

            <span className="block text-sm font-medium">
              End date
            </span>

            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value)
                setPage(1)
              }}
              className={inputClass}
            />

          </label>

          <div className="flex items-end">

            <button type="button"
              onClick={clearFilters}
              className="w-full rounded-lg border border-slate-200 px-4 py-2.5 text-sm hover:bg-slate-50"
            >
              
              Clear filters
            </button>

          </div>

        </div>

        {invalidRange && (
          <p className="mt-3 text-sm text-red-600">
            Start date must be on or before end date.
          </p>
        )}

        {lookups?.error && (
          <p className="mt-3 text-sm text-red-600">
            {lookups.error}
          </p>
        )}

      </section>

      {/* Live analytics: retain last successful results during refresh. */}
      {summaryPending && <p role="status" className="flex items-center gap-2 text-sm text-teal-700"><LoaderCircle size={16} className="animate-spin" />{summary ? 'Updating analytics — showing previous selection.' : 'Loading sales analytics...'}</p>}
      {summaryError && <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{summaryError}{summary ? ' — showing previous successful results.' : ''}</p>}
      {invalidRange && summary && <p className="text-sm text-amber-700">Invalid dates — showing previous successful results.</p>}
      {summary && (
        <>
          {/* KPI metrics */}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">

            <SalesMetric
              title="Matching Orders"
              value={number(summary.matching_orders)}
              icon={ShoppingCart}
              description="All orders matching filters"
            />

            <SalesMetric
              title="Net Sales"
              value={money(summary.sales)}
              icon={IndianRupee}
              description="All matching completed orders"
            />

            <SalesMetric
              title="Food Cost"
              value={money(summary.food_cost)}
              icon={Wallet}
              description="All matching completed orders"
            />

            <SalesMetric
              title="Contribution Profit"
              value={money(summary.profit)}
              icon={TrendingUp}
              description="All matching completed orders"
            />

            <SalesMetric title="Average Order Value" value={summary.average_order_value == null ? '—' : money(summary.average_order_value)} icon={IndianRupee} description="Per matching completed order" />
            <SalesMetric title="Contribution Margin" value={summary.contribution_margin == null ? '—' : percent(summary.contribution_margin)} icon={TrendingUp} description="Before fixed expenses" />
          </div>
          <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold">Daily sales and contribution</h2>
            <p className="mt-1 text-sm text-slate-500">Recorded completed orders · IST</p>
            {trendData.length ? <div className="mt-5 h-72"><ResponsiveContainer width="100%" height="100%"><LineChart data={trendData}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="day" tick={{fontSize: 11}} minTickGap={25} /><YAxis width={85} tickFormatter={value => `₹${number(value)}`} /><Tooltip formatter={money} /><Legend /><Line type="monotone" dataKey="sales" name="Net sales" stroke="#0d9488" dot={false} isAnimationActive={false} /><Line type="monotone" dataKey="profit" name="Contribution" stroke="#6366f1" dot={false} isAnimationActive={false} /></LineChart></ResponsiveContainer></div> : <p className="py-10 text-center text-sm text-slate-500">No completed orders for this selection.</p>}
          </section>

          {/* Channel analytics */}

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">

            <h2 className="font-semibold text-slate-900">
              Channel Performance
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Compare net sales and contribution profit across all matching completed orders.
            </p>

            {chartData.length > 0 ? (

              <>

                <div className="mt-6 h-72 min-w-0">

                  <ResponsiveContainer
                    width="100%"
                    height="100%"
                  >

                    <BarChart data={chartData}>

                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="#e2e8f0"
                      />

                      <XAxis
                        dataKey="channel"
                        tick={{ fontSize: 12 }}
                      />

                      <YAxis
                        tickFormatter={(value) =>
                          `₹${number(value)}`
                        }
                        tick={{ fontSize: 12 }}
                      />

                      <Tooltip
                        formatter={(value, name) => [
                          money(value),
                          name,
                        ]}
                      />

                      <Legend />

                      <Bar
                        dataKey="sales"
                        isAnimationActive={false}
                        cursor="pointer"
                        onClick={entry => { const code = entry?.payload?.code ?? entry?.code; if (code) changeChannel(channel === code ? '' : code) }}
                        name="Net Sales"
                        fill="#0d9488"
                        radius={[5, 5, 0, 0]}
                      />

                      <Bar
                        dataKey="profit"
                        isAnimationActive={false}
                        cursor="pointer"
                        onClick={entry => { const code = entry?.payload?.code ?? entry?.code; if (code) changeChannel(channel === code ? '' : code) }}
                        name="Contribution Profit"
                        fill="#6366f1"
                        radius={[5, 5, 0, 0]}
                      />

                    </BarChart>

                  </ResponsiveContainer>

                </div>

                <div className="mt-4 flex flex-wrap gap-2">

                  {chartData.map((item) => (

                    <button type="button"
                      key={item.code}
                      onClick={() =>
                        changeChannel(channel === item.code ? '' : item.code)
                      }
                      className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-medium text-teal-700 hover:bg-teal-100"
                    >
                      {channel === item.code ? 'Clear filter' : `Analyze ${item.channel}`}
                    </button>

                  ))}

                </div>

              </>

            ) : (

              <div className="py-16 text-center text-sm text-slate-500">
                No completed orders match these filters.
              </div>

            )}

          </section>

        </>
      )}

      {/* Loading and error states */}

      {loading && (

        <div className="flex items-center justify-center gap-3 rounded-xl bg-white p-12 text-slate-500">

          <LoaderCircle className="animate-spin" />

          Loading sales transactions...

        </div>

      )}

      {!loading && !invalidRange && result?.error && (

        <div className="flex items-center gap-3 rounded-lg bg-red-50 p-4 text-red-700">

          <AlertCircle size={20} />

          {result.error}

        </div>

      )}

      {!invalidRange && (
        <>
          {/* Transactions table */}

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">

            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 p-5">

              <div>

                <h2 className="font-semibold">
                  Sales Transactions
                </h2>

                <p className="mt-1 text-xs text-slate-500">
                  {number(totalOrders)} transactions match your filters
                </p>

              </div>

              <div className="relative w-full sm:w-72">

                <Search
                  size={17}
                  className="absolute left-3 top-3 text-slate-400"
                />

                <input
                  type="search"
                  aria-label="Search current page"
                  placeholder="Search this page..."
                  value={search}
                  onChange={(e) =>
                    setSearch(e.target.value)
                  }
                  className={`${inputClass} pl-10`}
                />

              </div>

            </div>

            <div className="p-3"><TableControls prefs={tablePrefs} headings={salesHeadings} required={requiredColumns} onSizeChange={() => { setPage(1); setSearch('') }} /></div>
            {tablePrefs.open && ready && <>
              <TableBody headings={salesHeadings} prefs={tablePrefs} required={requiredColumns}>
                  {visibleOrders.map((order) => (

                    <tr
                      key={order.id}
                      className="hover:bg-slate-50"
                    >

                      <td className="px-4 py-4">

                        <button type="button"
                          onClick={() =>
                            openDetail(order.id)
                          }
                          className="font-semibold text-teal-700 hover:underline"
                        >
                          #{order.id}
                        </button>

                        <p className="mt-1 text-xs text-slate-400">
                          {order.external_order_id || '—'}
                        </p>

                      </td>

                      <td className="px-4 py-4 text-slate-600">
                        {formatDate(order.order_date)}
                      </td>

                      <td className="px-4 py-4">
                        {order.channel}
                      </td>

                      <td className="px-4 py-4 font-medium">
                        {money(order.net_sales)}
                      </td>

                      <td className="px-4 py-4">
                        {money(order.food_cost)}
                      </td>

                      <td className={`px-4 py-4 font-semibold ${
                        order.contribution_profit < 0
                          ? 'text-red-600'
                          : 'text-green-600'
                      }`}>
                        {money(order.contribution_profit)}
                      </td>

                      <td className="px-4 py-4">
                        {percent(order.contribution_margin)}
                      </td>

                      <td className="px-4 py-4">

                        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                          order.status === 'COMPLETED'
                            ? 'bg-green-50 text-green-700'
                            : order.status === 'PENDING'
                              ? 'bg-blue-50 text-blue-700'
                              : order.status === 'CANCELLED'
                                ? 'bg-red-50 text-red-700'
                                : 'bg-amber-50 text-amber-700'
                        }`}>
                          {order.status}
                        </span>

                      </td>

                      <td className="px-4 py-4">

                        <button type="button"
                          onClick={() =>
                            openDetail(order.id)
                          }
                          className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-600 hover:bg-slate-100"
                        >
                          <Eye size={15} />
                          View
                        </button>

                      </td>

                    </tr>

                  ))}

              </TableBody>
              <TablePager page={page} total={totalOrders} size={pageSize} onPage={value => { setSearch(''); setPage(value) }} />
            </>}
          </section>

        </>

      )}

      {/* New sale drawer */}

      <Drawer
        title="Record New Sale"
        open={newSaleOpen}
        onClose={() => {
          if (!busy) closeNewSale()
        }}
        busy={busy}
      >

        {newSaleOpen && (

          !lookups ? (

            <p className="text-sm text-slate-500">
              Loading menu and sales channels...
            </p>

          ) : lookups.error ? (

            <p className="text-sm text-red-600">
              {lookups.error}
            </p>

          ) : (

            <SaleForm
              menu={menu}
              channels={channels}
              onSuccess={saleSaved}
              onBusyChange={setBusy}
            />

          )

        )}

      </Drawer>

      {/* Transaction details drawer */}

      <Drawer
  title={
    managementMode === 'edit'
      ? `Edit Order #${detailId}`
      : managementMode === 'cancel'
        ? `Manage Order #${detailId}`
        : managementMode === 'history'
          ? `Order History #${detailId}`
          : `Order Details ${detailId ? `#${detailId}` : ''}`
  }
  open={detailId !== null}
  busy={busy}
  onClose={() => {

    if (!busy) {

      setDetailId(null)

      setManagementMode('view')

    }

  }}

      >

        {detailLoading && (

          <div className="flex items-center gap-3 text-slate-500">

            <LoaderCircle className="animate-spin" />

            Loading order details...

          </div>

        )}

        {!detailLoading && detailResult?.error && (

          <p className="text-sm text-red-600">
            {detailResult.error}
          </p>

        )}

      {detail && !detailLoading && (

  <div className="mb-6 flex flex-wrap gap-2">

    <button type="button"
      disabled={busy}
      onClick={() =>
        setManagementMode('view')
      }
      className={`rounded-lg border px-3 py-2 text-sm font-medium ${
        managementMode === 'view'
          ? 'border-teal-600 bg-teal-50 text-teal-700'
          : 'border-slate-200'
      }`}
    >
      Details
    </button>

    <button type="button"
      disabled={busy}
      onClick={() => setManagementMode('history')}
      className={`rounded-lg border px-3 py-2 text-sm font-medium ${
        managementMode === 'history'
          ? 'border-teal-600 bg-teal-50 text-teal-700'
          : 'border-slate-200'
      }`}
    >
      History
    </button>

    {['COMPLETED', 'PENDING'].includes(detail.status) && (

      <>

        <button type="button"
          disabled={busy}
          onClick={() =>
            setManagementMode('edit')
          }
          className={`rounded-lg border px-3 py-2 text-sm font-medium ${
            managementMode === 'edit'
              ? 'border-teal-600 bg-teal-50 text-teal-700'
              : 'border-slate-200'
          }`}
        >
          Edit Details
        </button>

        <button type="button"
          disabled={busy}
          onClick={() =>
            setManagementMode('cancel')
          }
          className={`rounded-lg border px-3 py-2 text-sm font-medium ${
            managementMode === 'cancel'
              ? 'border-red-400 bg-red-50 text-red-700'
              : 'border-slate-200 text-red-600'
          }`}
        >
          Cancel / Refund
        </button>

      </>

    )}


  </div>

)}


        {detail && managementMode === 'edit' && (

  <EditSaleForm

    key={`edit-${detail.id}`}

    order={detail}

    channels={channels}

    onSuccess={modificationSaved}

    onBusyChange={setBusy}

  />

)}

{detail && managementMode === 'cancel' && (

  <CancelSaleForm

    key={`cancel-${detail.id}`}

    order={detail}

    onSuccess={modificationSaved}

    onBusyChange={setBusy}

  />

)}


        {detail && managementMode === 'view' && (

             <div className="space-y-6">

            <section className="rounded-xl bg-slate-50 p-4">

              <h3 className="font-semibold">
                Transaction Information
              </h3>

              <div className="mt-4 grid grid-cols-2 gap-4 text-sm">

                {[
                  ['Reference', detail.external_order_id],
                  ['Channel', detail.channel],
                  ['Order Type', detail.order_type],
                  ['Status', detail.status],
                  ['Order Date', formatDate(detail.order_date)],
                ].map(([label, value]) => (

                  <div key={label}>

                    <p className="text-xs text-slate-500">
                      {label}
                    </p>

                    <p className="mt-1 font-medium">
                      {value || '—'}
                    </p>

                  </div>

                ))}

              </div>

            </section>

            <section>

              <h3 className="mb-3 font-semibold">
                Ordered Items
              </h3>

              <div className="space-y-3">

                {(detail.items ?? []).map((item, index) => (

                  <div
                    key={`${item.menu_item_id}-${index}`}
                    className="rounded-lg border border-slate-200 p-4"
                  >

                    <div className="flex justify-between gap-3">

                      <p className="font-medium">
                        {item.menu_item}
                      </p>

                      <p className="font-semibold">
                        {money(item.total_price)}
                      </p>

                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-500">

                      <p>Quantity: {item.quantity}</p>

                      <p>
                        Unit price: {money(item.unit_price)}
                      </p>

                      <p>
                        Unit cost: {money(item.unit_food_cost)}
                      </p>

                      <p>
                        Total cost: {money(item.total_food_cost)}
                      </p>

                    </div>

                  </div>

                ))}

              </div>

            </section>

            <section className="rounded-xl border border-slate-200 p-4">

              <h3 className="mb-4 font-semibold">
                Financial Breakdown
              </h3>

              <div className="space-y-3">

                {[
                  ['Gross Sales', detail.gross_amount],
                  ['Discount', detail.discount_amount],
                  ['Net Sales', detail.net_sales],
                  ['Tax', detail.tax_amount],
                  ['Food Cost', detail.food_cost],
                  ['Commission', detail.commission_amount],
                  ['Packaging Cost', detail.packaging_cost],
                ].map(([label, value]) => (

                  <div
                    key={label}
                    className="flex justify-between text-sm"
                  >

                    <span className="text-slate-500">
                      {label}
                    </span>

                    <span className="font-medium">
                      {money(value)}
                    </span>

                  </div>

                ))}

                <div className="border-t border-slate-200 pt-4">

                  <div className="flex justify-between font-bold">

                    <span>Contribution Profit</span>

                    <span className={
                      detail.contribution_profit < 0
                        ? 'text-red-600'
                        : 'text-green-600'
                    }>
                      {money(detail.contribution_profit)}
                    </span>

                  </div>

                  <div className="mt-3 flex justify-between text-sm">

                    <span>Contribution Margin</span>

                    <span className="font-semibold">
                      {percent(detail.contribution_margin)}
                    </span>

                  </div>

                </div>

              </div>

            </section>

          </div>

        )}

        {detail && managementMode === 'history' && (

  <OrderHistory

    key={`history-${detail.id}`}

    orderId={detail.id}

    channels={channels}

  />

)}

      </Drawer>

    </div>

  )
}