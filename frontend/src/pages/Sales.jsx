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
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  AlertCircle,
} from 'lucide-react'

import {
  ResponsiveContainer,
  BarChart,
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

const PAGE_SIZE = 20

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
  const [refresh, setRefresh] = useState(0)

  const [result, setResult] = useState(null)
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
    channel,
    startDate,
    endDate,
    statusFilter,
    refresh,
  ])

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
      limit: PAGE_SIZE,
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
  const totalPages = pagination?.total_pages ?? 0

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

  // Financial metrics for completed transactions on the loaded page
  const completedOrders = orders.filter(
    (order) => order.status === 'COMPLETED'
  )

  const pageSales = completedOrders.reduce(
    (sum, order) => sum + Number(order.net_sales),
    0
  )

  const pageFoodCost = completedOrders.reduce(
    (sum, order) => sum + Number(order.food_cost),
    0
  )

  const pageProfit = completedOrders.reduce(
    (sum, order) =>
      sum + Number(order.contribution_profit),
    0
  )

  // Aggregate current-page transactions by channel

  const grouped = {}

  for (const order of completedOrders) {

    const code = order.channel_code

    if (!grouped[code]) {

      grouped[code] = {
        code,
        channel: order.channel,
        sales: 0,
        profit: 0,
        orders: 0,
      }

    }

    grouped[code].sales += Number(order.net_sales)

    grouped[code].profit += Number(
      order.contribution_profit
    )

    grouped[code].orders += 1

  }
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

  const chartData = Object.values(grouped)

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

          <button
            onClick={() => setRefresh((v) => v + 1)}
            className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium"
          >
            <RefreshCw size={16} />
            Refresh
          </button>

          <button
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

            <button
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

      {ready && (

        <>

          {/* KPI metrics */}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">

            <SalesMetric
              title="Matching Orders"
              value={number(totalOrders)}
              icon={ShoppingCart}
              description="All orders matching filters"
            />

            <SalesMetric
              title="Net Sales"
              value={money(pageSales)}
              icon={IndianRupee}
              description="Completed orders on current page"
            />

            <SalesMetric
              title="Food Cost"
              value={money(pageFoodCost)}
              icon={Wallet}
              description="Completed orders on current page"
            />

            <SalesMetric
              title="Contribution Profit"
              value={money(pageProfit)}
              icon={TrendingUp}
              description="Completed orders on current page"
            />

          </div>

          {/* Channel analytics */}

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">

            <h2 className="font-semibold text-slate-900">
              Channel Performance
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Compare net sales and contribution profit across completed orders on the current page.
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
                        name="Net Sales"
                        fill="#0d9488"
                        radius={[5, 5, 0, 0]}
                      />

                      <Bar
                        dataKey="profit"
                        name="Contribution Profit"
                        fill="#6366f1"
                        radius={[5, 5, 0, 0]}
                      />

                    </BarChart>

                  </ResponsiveContainer>

                </div>

                <div className="mt-4 flex flex-wrap gap-2">

                  {chartData.map((item) => (

                    <button
                      key={item.code}
                      onClick={() =>
                        changeChannel(item.code)
                      }
                      className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-medium text-teal-700 hover:bg-teal-100"
                    >
                      Analyze {item.channel}
                    </button>

                  ))}

                </div>

              </>

            ) : (

              <div className="py-16 text-center text-sm text-slate-500">
                No completed orders available for the current page.
              </div>

            )}

          </section>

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

            <div className="overflow-x-auto">

              <table className="w-full whitespace-nowrap text-left text-sm">

                <thead className="bg-slate-50 text-xs uppercase text-slate-500">

                  <tr>

                    {[
                      'Order',
                      'Date & Time',
                      'Channel',
                      'Recorded Net Sales',
                      'Recorded Food Cost',
                      'Recorded Profit',
                      'Recorded Margin',
                      'Status',
                      'Action',
                    ].map((heading) => (

                      <th
                        key={heading}
                        className="px-4 py-3 font-semibold"
                      >
                        {heading}
                      </th>

                    ))}

                  </tr>

                </thead>

                <tbody className="divide-y divide-slate-100">

                  {visibleOrders.map((order) => (

                    <tr
                      key={order.id}
                      className="hover:bg-slate-50"
                    >

                      <td className="px-4 py-4">

                        <button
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

                        <button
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

                  {visibleOrders.length === 0 && (

                    <tr>
                      <td
                        colSpan={9}
                        className="p-12 text-center text-slate-500"
                      >
                        No matching transactions found.
                      </td>
                    </tr>

                  )}

                </tbody>

              </table>

            </div>

            {/* Pagination */}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 p-4">

              <p className="text-sm text-slate-500">

                {totalOrders === 0
                  ? '0 transactions'
                  : `${(page - 1) * PAGE_SIZE + 1}–${Math.min(
                      page * PAGE_SIZE,
                      totalOrders
                    )} of ${number(totalOrders)}`}

              </p>

              <div className="flex items-center gap-3">

                <button
                  disabled={page <= 1}
                  onClick={() => {
                    setSearch('')
                    setPage((value) => value - 1)
                  }}
                  className="rounded-lg border p-2 disabled:opacity-40"
                  aria-label="Previous page"
                >
                  <ChevronLeft size={18} />
                </button>

                <span className="text-sm">
                  Page {totalPages ? page : 0} of {totalPages}
                </span>

                <button
                  disabled={page >= totalPages}
                  onClick={() => {
                    setSearch('')
                    setPage((value) => value + 1)
                  }}
                  className="rounded-lg border p-2 disabled:opacity-40"
                  aria-label="Next page"
                >
                  <ChevronRight size={18} />
                </button>

              </div>

            </div>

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

    <button
      type="button"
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

    <button
      type="button"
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

        <button
          type="button"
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

        <button
          type="button"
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