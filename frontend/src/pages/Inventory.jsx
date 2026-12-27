
import { useEffect, useState } from 'react'

import {
  useLocation,
  useSearchParams,
} from 'react-router-dom'

import {
  Plus,
  Pencil,
  Package,
  Truck,
  Trash2,
  RefreshCw,
  AlertTriangle,
  LoaderCircle,
} from 'lucide-react'

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'

import { stockApi } from '../api/stock'
import { money, number } from '../utils/format'

import Drawer from '../components/common/Drawer'
import IngredientForm from '../components/inventory/IngredientForm'
import StockMovementForm from '../components/inventory/StockMovementForm'

const COLORS = [
  '#0d9488',
  '#d97706',
  '#dc2626',
  '#2563eb',
  '#8b5cf6',
]

const card =
  'min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm'

function localDate(value) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(value))

  const get = type =>
    parts.find(p => p.type === type)?.value

  return `${get('year')}-${get('month')}-${get('day')}`
}

function groupCost(rows, getKey) {
  const totals = new Map()

  rows.forEach(row => {
    const key = getKey(row)

    totals.set(
      key,
      (totals.get(key) || 0) +
        Number(row.movement_cost)
    )
  })

  return [...totals.entries()].map(([name, value]) => ({
    name,
    value,
  }))
}

export default function Inventory() {
  const location = useLocation()

  const [searchParams, setSearchParams] =
    useSearchParams()

  const mode = location.pathname === '/purchases'
    ? 'purchases'
    : location.pathname === '/wastage'
      ? 'wastage'
      : 'inventory'

  const action = searchParams.get('action')
  const [days, changeDays] = useState(30)
  const [search, changeSearch] = useState('')
  const [status, changeStatus] = useState(action === 'alerts' ? 'ATTENTION' : '')
  const [ingredientFilter, changeIngredientFilter] = useState('')
  const [reasonFilter, changeReasonFilter] = useState('')
  const [notice, setNotice] = useState('')
  const [drawer, setDrawer] = useState(() => {
    if (action === 'ingredient') return { mode: 'ingredient', item: null }
    if (action === 'purchase' || action === 'wastage') {
      return { mode: 'movement', type: action.toUpperCase(), ingredient: null }
    }
    return null
  })
  const [busy, setBusy] = useState(false)
  const [refresh, changeRefresh] = useState(0)
  const [page, setPage] = useState(1)
  const [result, setResult] = useState(null)

  const setDays = value => { changeDays(value); setPage(1) }
  const setSearch = value => { changeSearch(value); setPage(1) }
  const setStatus = value => { changeStatus(value); setPage(1) }
  const setIngredientFilter = value => { changeIngredientFilter(value); setPage(1) }
  const setReasonFilter = value => { changeReasonFilter(value); setPage(1) }
  const setRefresh = value => { changeRefresh(value); setPage(1) }

  const loading = result?.days !== days || result?.refresh !== refresh
  const error = loading ? '' : result.error
  const ingredients = loading || error ? [] : result.ingredients
  const movements = loading || error ? [] : result.movements

  useEffect(() => {
    let active = true
    Promise.all([stockApi.getCatalog(), stockApi.getMovements(days)])
      .then(([catalog, history]) => {
        if (!Array.isArray(catalog) || !Array.isArray(history)) {
          throw new Error('Invalid inventory API response')
        }
        if (active) setResult({ days, refresh, ingredients: catalog, movements: history, error: '' })
      })
      .catch(err => {
        if (active) setResult({
          days, refresh, ingredients: [], movements: [],
          error: err.response?.data?.error || err.response?.data?.msg || 'Unable to load inventory data',
        })
      })
    return () => { active = false }
  }, [days, refresh])

  const openMovement = (type, ingredient = null) => {
    setDrawer({ mode: 'movement', type, ingredient })
  }

  const closeDrawer = () => {
    setDrawer(null)
    if (searchParams.has('action')) {
      const next = new URLSearchParams(searchParams)
      next.delete('action')
      setSearchParams(next, { replace: true })
    }
  }

  const activeIngredients = ingredients.filter(
    i => i.is_active
  )

  const healthy = activeIngredients.filter(
    i => i.stock_status === 'IN_STOCK'
  )

  const lowStock = activeIngredients.filter(
    i => i.stock_status === 'LOW_STOCK'
  )

  const outOfStock = activeIngredients.filter(
    i => i.stock_status === 'OUT_OF_STOCK'
  )

  const totalValue = ingredients.reduce(
    (sum, i) => sum + Number(i.stock_value),
    0
  )

  const stockHealth = [
    {
      name: 'Healthy',
      status: 'IN_STOCK',
      value: healthy.length,
    },
    {
      name: 'Low stock',
      status: 'LOW_STOCK',
      value: lowStock.length,
    },
    {
      name: 'Out of stock',
      status: 'OUT_OF_STOCK',
      value: outOfStock.length,
    },
  ]

  const visibleIngredients = ingredients
    .filter(i =>
      i.name.toLowerCase().includes(
        search.toLowerCase()
      ) && (
        !status ||
        (status === 'ARCHIVED' && !i.is_active) ||
        (
          i.is_active &&
          (
            i.stock_status === status ||
            (
              status === 'ATTENTION' &&
              i.stock_status !== 'IN_STOCK'
            )
          )
        )
      )
    )
    .sort((a, b) =>
      Number(b.is_active) - Number(a.is_active) ||
      a.current_stock - b.current_stock
    )

  const baseMovements = movements.filter(m =>
    mode === 'purchases'
      ? m.movement_type === 'PURCHASE'
      : mode === 'wastage'
        ? m.movement_type === 'WASTAGE'
        : true
  )

  const filteredMovements = baseMovements.filter(m =>
    (
      !ingredientFilter ||
      String(m.ingredient_id) === ingredientFilter
    ) &&
    (
      !reasonFilter ||
      (m.reason || 'Not recorded') === reasonFilter
    ) &&
    (
      `${m.ingredient_name} ${m.reason || ''} ${m.supplier || ''} ${m.reference || ''}`
        .toLowerCase()
        .includes(search.toLowerCase())
    )
  )

  const daily = groupCost(
    filteredMovements,
    m => localDate(m.created_at)
  ).sort((a, b) => a.name.localeCompare(b.name))

  const ingredientCosts = groupCost(
    baseMovements.filter(m =>
      !reasonFilter ||
      (m.reason || 'Not recorded') === reasonFilter
    ),
    m => m.ingredient_name
  ).sort((a, b) => b.value - a.value)

  const reasonCosts = groupCost(
    baseMovements.filter(m =>
      !ingredientFilter ||
      String(m.ingredient_id) === ingredientFilter
    ),
    m => m.reason || 'Not recorded'
  ).sort((a, b) => b.value - a.value)

  const totalMovementCost = filteredMovements.reduce(
    (sum, m) => sum + Number(m.movement_cost),
    0
  )

  const pageSize = 15

  const pageCount = Math.max(
    1,
    Math.ceil(filteredMovements.length / pageSize)
  )

  const currentPage = Math.min(page, pageCount)

  const visibleMovements = filteredMovements.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  )

  const saved = () => {
    closeDrawer()
    setNotice(
      'Changes saved successfully. Refreshing live stock.'
    )
    setRefresh(v => v + 1)
  }

  const selectIngredientChart = name => {
    const item = ingredients.find(i => i.name === name)

    if (item) {
      setIngredientFilter(old =>
        old === String(item.id)
          ? ''
          : String(item.id)
      )
    }
  }

  const movementType =
    mode === 'wastage' ? 'WASTAGE' : 'PURCHASE'

  return (
    <div className="space-y-6">

      <header className="flex flex-wrap items-center justify-between gap-4">

        <div>
          <p className="text-xs font-semibold tracking-widest text-brand-700">
            RESTAURANT OPERATIONS
          </p>

          <h1 className="mt-2 text-3xl font-bold">
            {mode === 'inventory'
              ? 'Inventory command centre'
              : mode === 'purchases'
                ? 'Purchase management'
                : 'Wastage intelligence'}
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Live operational data · PostgreSQL
          </p>
        </div>

        <div className="flex flex-wrap gap-2">

          <button
            aria-label="Refresh"
            disabled={loading}
            onClick={() => setRefresh(v => v + 1)}
            className="rounded-lg border bg-white p-3"
          >
            <RefreshCw size={18} />
          </button>

          {mode === 'inventory' && (
            <button
              disabled={loading || Boolean(error)}
              onClick={() =>
                setDrawer({
                  mode: 'ingredient',
                  item: null,
                })
              }
              className="flex items-center gap-2 rounded-lg border bg-white px-4 py-3"
            >
              <Plus size={18} />
              Add ingredient
            </button>
          )}

          <button
            disabled={loading || Boolean(error)}
            onClick={() => openMovement(movementType)}
            className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-3 font-medium text-white"
          >
            {mode === 'wastage'
              ? <Trash2 size={19} />
              : <Truck size={19} />}

            {mode === 'wastage'
              ? 'Record wastage'
              : 'Record purchase'}
          </button>

        </div>

      </header>

      {notice && (
        <div className="flex justify-between rounded-lg bg-green-50 p-4 text-sm text-green-800">
          {notice}
          <button onClick={() => setNotice('')}>
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center gap-3 py-20">
          <LoaderCircle className="animate-spin" />
          Loading restaurant stock...
        </div>
      ) : error ? (
        <div className="rounded-lg bg-red-50 p-4 text-red-700">
          {error}
        </div>
      ) : (
        <>

          {mode === 'inventory' && (
            <>

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">

                {[
                  ['Stock value', money(totalValue), ''],
                  ['Healthy ingredients', healthy.length, 'IN_STOCK'],
                  ['Low stock', lowStock.length, 'LOW_STOCK'],
                  ['Out of stock', outOfStock.length, 'OUT_OF_STOCK'],
                ].map(([label, value, filter]) => (
                  <button
                    key={label}
                    onClick={() => setStatus(filter)}
                    className={`${card} text-left hover:border-brand-500`}
                  >
                    <p className="text-sm text-slate-500">
                      {label}
                    </p>
                    <p className="mt-3 text-2xl font-bold">
                      {value}
                    </p>
                  </button>
                ))}

              </div>

              <div className="grid gap-5 xl:grid-cols-2">

                <section className={card}>
                  <h2 className="font-semibold">
                    Stock health
                  </h2>

                  <div className="h-64">

                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={stockHealth}
                          dataKey="value"
                          nameKey="name"
                          innerRadius="55%"
                          outerRadius="80%"
                          cursor="pointer"
                          onClick={entry => {
                            const selected =
                              entry.payload ?? entry

                            setStatus(selected.status)
                          }}
                        >
                          {stockHealth.map((item, index) => (
                            <Cell
                              key={item.name}
                              fill={COLORS[index]}
                            />
                          ))}
                        </Pie>

                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>

                  </div>

                  {stockHealth.map((item, index) => (
                    <button
                      key={item.name}
                      onClick={() => setStatus(item.status)}
                      className="flex w-full items-center gap-2 p-2 text-sm hover:bg-slate-50"
                    >
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ background: COLORS[index] }}
                      />
                      {item.name}

                      <strong className="ml-auto">
                        {item.value}
                      </strong>
                    </button>
                  ))}

                </section>

                <section className={card}>

                  <h2 className="font-semibold">
                    Purchase requirements
                  </h2>

                  <p className="mt-1 text-xs text-slate-500">
                    Quantities needed to reach configured
                    reorder thresholds.
                  </p>

                  <div className="mt-4 space-y-3">

                    {[...outOfStock, ...lowStock].map(item => (
                      <div
                        key={item.id}
                        className="flex items-center gap-3 rounded-lg border p-3"
                      >
                        <AlertTriangle
                          className="shrink-0 text-amber-600"
                          size={20}
                        />

                        <div className="flex-1">
                          <p className="font-medium">
                            {item.name}
                          </p>

                          <p className="text-xs text-slate-500">
                            Shortfall: {number(Math.max(
                              0,
                              item.reorder_level -
                                item.current_stock
                            ))} {item.unit}
                          </p>
                        </div>

                        <button
                          onClick={() =>
                            openMovement('PURCHASE', item)
                          }
                          className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700"
                        >
                          Purchase
                        </button>
                      </div>
                    ))}

                    {!lowStock.length &&
                     !outOfStock.length && (
                      <p className="py-10 text-center text-sm text-green-700">
                        No current stock alerts.
                      </p>
                    )}

                  </div>

                </section>

              </div>

              <section className={card}>

                <div className="flex flex-wrap items-center justify-between gap-3">

                  <h2 className="font-semibold">
                    Ingredient inventory
                  </h2>

                  <div className="flex flex-wrap gap-2">

                    <input
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                      placeholder="Search ingredient..."
                      className="rounded-lg border p-2 text-sm"
                    />

                    <select
                      value={status}
                      onChange={e => setStatus(e.target.value)}
                      className="rounded-lg border p-2 text-sm"
                    >
                      <option value="">All ingredients</option>
                      <option value="IN_STOCK">Healthy</option>
                      <option value="LOW_STOCK">Low stock</option>
                      <option value="OUT_OF_STOCK">Out of stock</option>
                      <option value="ATTENTION">Requires attention</option>
                      <option value="ARCHIVED">Archived</option>
                    </select>

                  </div>

                </div>

                <div className="mt-5 overflow-x-auto">

                  <table className="w-full whitespace-nowrap text-left text-sm">

                    <thead className="bg-slate-50">
                      <tr>
                        {[
                          'Ingredient',
                          'Stock',
                          'Reorder level',
                          'Standard cost',
                          'Stock value',
                          'Status',
                          'Actions',
                        ].map(label => (
                          <th key={label} className="p-3">
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>

                    <tbody>
                      {visibleIngredients.map(item => (
                        <tr key={item.id} className="border-b">

                          <td className="p-3 font-medium">
                            {item.name}
                          </td>

                          <td className="p-3">
                            {item.current_stock} {item.unit}
                          </td>

                          <td className="p-3">
                            {item.reorder_level} {item.unit}
                          </td>

                          <td className="p-3">
                            {money(item.cost_per_unit)}
                          </td>

                          <td className="p-3">
                            {money(item.stock_value)}
                          </td>

                          <td className={`p-3 ${
                            !item.is_active
                              ? 'text-slate-400'
                              : item.stock_status === 'IN_STOCK'
                                ? 'text-green-700'
                                : 'text-red-600'
                          }`}>
                            {!item.is_active
                              ? 'Archived'
                              : item.stock_status.replaceAll('_', ' ')}
                          </td>

                          <td className="p-3">
                            <div className="flex gap-3">

                              <button
                                title="Edit ingredient"
                                onClick={() =>
                                  setDrawer({
                                    mode: 'ingredient',
                                    item,
                                  })
                                }
                                className="text-brand-700"
                              >
                                <Pencil size={18} />
                              </button>

                              {item.is_active && (
                                <>
                                  <button
                                    title="Record purchase"
                                    onClick={() =>
                                      openMovement('PURCHASE', item)
                                    }
                                    className="text-brand-700"
                                  >
                                    <Truck size={18} />
                                  </button>

                                  <button
                                    title="Adjust stock"
                                    onClick={() =>
                                      openMovement('ADJUSTMENT_IN', item)
                                    }
                                  >
                                    <Package size={18} />
                                  </button>

                                  <button
                                    title="Record wastage"
                                    onClick={() =>
                                      openMovement('WASTAGE', item)
                                    }
                                    className="text-red-600"
                                  >
                                    <Trash2 size={18} />
                                  </button>
                                </>
                              )}

                            </div>
                          </td>

                        </tr>
                      ))}
                    </tbody>

                  </table>

                  {!visibleIngredients.length && (
                    <p className="py-10 text-center text-slate-500">
                      No matching ingredients.
                    </p>
                  )}

                </div>

              </section>

            </>
          )}

          {mode !== 'inventory' && (

            <>

              <div className="grid gap-4 sm:grid-cols-3">

                {[
                  [
                    mode === 'wastage'
                      ? 'Recorded wastage cost'
                      : 'Purchase expenditure',
                    money(totalMovementCost),
                  ],
                  [
                    mode === 'wastage'
                      ? 'Wastage events'
                      : 'Purchase entries',
                    number(filteredMovements.length),
                  ],
                  [
                    'Affected ingredients',
                    new Set(
                      filteredMovements.map(
                        m => m.ingredient_id
                      )
                    ).size,
                  ],
                ].map(([label, value]) => (
                  <article key={label} className={card}>
                    <p className="text-sm text-slate-500">
                      {label}
                    </p>

                    <p className="mt-3 text-2xl font-bold">
                      {value}
                    </p>
                  </article>
                ))}

              </div>

              <section className={card}>

                <h2 className="font-semibold">
                  {mode === 'wastage'
                    ? 'Daily financial losses'
                    : 'Daily purchase expenditure'}
                </h2>

                <div className="mt-5 h-72">

                  {daily.length ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={daily}>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="name"
                          tickFormatter={v => v.slice(5)}
                        />
                        <YAxis />
                        <Tooltip formatter={money} />
                        <Bar
                          dataKey="value"
                          name="Amount"
                          fill={
                            mode === 'wastage'
                              ? '#dc2626'
                              : '#0d9488'
                          }
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <p className="py-20 text-center text-slate-500">
                      No matching records.
                    </p>
                  )}

                </div>

              </section>

              <div className="grid gap-5 xl:grid-cols-2">

                <section className={card}>

                  <h2 className="font-semibold">
                    Cost by ingredient
                  </h2>

                  <p className="text-xs text-slate-500">
                    Click an ingredient to filter transactions.
                  </p>

                  <div className="mt-4 space-y-4">

                    {ingredientCosts.map(item => (
                      <button
                        key={item.name}
                        onClick={() =>
                          selectIngredientChart(item.name)
                        }
                        className="block w-full text-left"
                      >
                        <div className="flex justify-between text-sm">
                          <span>{item.name}</span>
                          <strong>{money(item.value)}</strong>
                        </div>

                        <div className="mt-2 h-3 rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-brand-600"
                            style={{
                              width: `${
                                item.value /
                                Math.max(
                                  1,
                                  ingredientCosts[0]?.value || 0
                                ) * 100
                              }%`,
                            }}
                          />
                        </div>
                      </button>
                    ))}

                  </div>

                </section>

                {mode === 'wastage' ? (

                  <section className={card}>

                    <h2 className="font-semibold">
                      Why are ingredients being wasted?
                    </h2>

                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={reasonCosts.filter(r => r.value > 0)}
                            dataKey="value"
                            nameKey="name"
                            innerRadius="50%"
                            outerRadius="80%"
                            cursor="pointer"
                            onClick={entry => {
                              const name =
                                (entry.payload ?? entry).name

                              setReasonFilter(old =>
                                old === name ? '' : name
                              )
                            }}
                          >
                            {reasonCosts
                              .filter(r => r.value > 0)
                              .map((row, index) => (
                                <Cell
                                  key={row.name}
                                  fill={COLORS[index % COLORS.length]}
                                />
                              ))}
                          </Pie>
                          <Tooltip formatter={money} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>

                    {reasonCosts.map(row => (
                      <button
                        key={row.name}
                        onClick={() =>
                          setReasonFilter(old =>
                            old === row.name ? '' : row.name
                          )
                        }
                        className="flex w-full justify-between p-2 text-sm hover:bg-slate-50"
                      >
                        {row.name}
                        <strong>{money(row.value)}</strong>
                      </button>
                    ))}

                  </section>

                ) : (

                  <section className={card}>
                    <h2 className="font-semibold">
                      Purchasing insights
                    </h2>

                    {ingredientCosts.length ? (
                      <div className="mt-5 space-y-3">
                        <p className="text-sm text-slate-500">
                          Largest recorded purchase expense
                        </p>

                        <p className="text-xl font-bold">
                          {ingredientCosts[0].name}
                        </p>

                        <p className="text-2xl text-brand-700">
                          {money(ingredientCosts[0].value)}
                        </p>

                        <p className="text-sm text-slate-500">
                          Review purchase frequency and
                          current stock before placing
                          another order.
                        </p>
                      </div>
                    ) : (
                      <p className="mt-4 text-sm text-slate-500">
                        No purchase insights available.
                      </p>
                    )}
                  </section>

                )}

              </div>

            </>
          )}

          <section className={card}>

            <h2 className="font-semibold">
              {mode === 'inventory'
                ? 'Stock movement history'
                : mode === 'wastage'
                  ? 'Wastage records'
                  : 'Purchase records'}
            </h2>

            <div className="mt-4 flex flex-wrap gap-2">

              {[
                [1, 'Today'],
                [7, '7 days'],
                [30, '30 days'],
                [90, '90 days'],
                [365, '1 year'],
              ].map(([value, label]) => (
                <button
                  key={value}
                  onClick={() => setDays(value)}
                  className={`rounded-lg px-3 py-2 text-sm ${
                    days === value
                      ? 'bg-brand-600 text-white'
                      : 'bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}

            </div>

            <div className="mt-4 flex flex-wrap gap-2">

              <select
                value={ingredientFilter}
                onChange={e =>
                  setIngredientFilter(e.target.value)
                }
                className="rounded-lg border p-2 text-sm"
              >
                <option value="">All ingredients</option>

                {ingredients.map(i => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>

              {mode === 'wastage' && (
                <select
                  value={reasonFilter}
                  onChange={e =>
                    setReasonFilter(e.target.value)
                  }
                  className="rounded-lg border p-2 text-sm"
                >
                  <option value="">All wastage reasons</option>

                  {[...new Set(
                    baseMovements.map(
                      m => m.reason || 'Not recorded'
                    )
                  )].map(reason => (
                    <option key={reason}>{reason}</option>
                  ))}
                </select>
              )}

              {mode !== 'inventory' && (
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search records..."
                  className="rounded-lg border p-2 text-sm"
                />
              )}

              <button
                onClick={() => {
                  setSearch('')
                  setIngredientFilter('')
                  setReasonFilter('')
                }}
                className="rounded-lg border px-3 text-sm"
              >
                Clear filters
              </button>

            </div>

            <div className="mt-5 overflow-x-auto">

              <table className="w-full whitespace-nowrap text-left text-sm">

                <thead className="bg-slate-50">
                  <tr>
                    {[
                      'Date',
                      'Ingredient',
                      'Movement',
                      'Quantity',
                      'Value',
                      'Reason / Supplier',
                      'Action',
                    ].map(label => (
                      <th key={label} className="p-3">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>

                  {visibleMovements.map(row => (
                    <tr key={row.id} className="border-b">

                      <td className="p-3">
                        {localDate(row.created_at)}
                      </td>

                      <td className="p-3 font-medium">
                        {row.ingredient_name}
                      </td>

                      <td className={`p-3 ${
                        row.movement_type === 'PURCHASE'
                          ? 'text-green-700'
                          : row.movement_type === 'WASTAGE'
                            ? 'text-red-600'
                            : 'text-slate-600'
                      }`}>
                        {row.movement_type.replaceAll('_', ' ')}
                      </td>

                      <td className="p-3">
                        {row.quantity} {row.unit}
                      </td>

                      <td className="p-3">
                        {money(row.movement_cost)}
                      </td>

                      <td className="p-3">
                        {row.reason || row.supplier || '—'}
                      </td>

                      <td className="p-3">
                        {['PURCHASE', 'WASTAGE']
                          .includes(row.movement_type) && (
                            <button
                              onClick={() =>
                                setDrawer({
                                  mode: 'correction',
                                  movement: row,
                                })
                              }
                              className="flex items-center gap-2 text-brand-700"
                            >
                              <Pencil size={16} />
                              Correct
                            </button>
                          )}
                      </td>

                    </tr>
                  ))}

                </tbody>

              </table>

              {!visibleMovements.length && (
                <p className="py-10 text-center text-slate-500">
                  No matching stock movements.
                </p>
              )}

            </div>

            <div className="mt-5 flex items-center justify-between text-sm">

              <button
                disabled={currentPage <= 1}
                onClick={() => setPage(currentPage - 1)}
                className="rounded-lg border px-3 py-2 disabled:opacity-40"
              >
                Previous
              </button>

              <span>
                Page {currentPage} of {pageCount}
              </span>

              <button
                disabled={currentPage >= pageCount}
                onClick={() => setPage(currentPage + 1)}
                className="rounded-lg border px-3 py-2 disabled:opacity-40"
              >
                Next
              </button>

            </div>

          </section>

        </>
      )}

      <Drawer
        open={Boolean(drawer) && !loading && !error}
        busy={busy}
        onClose={() => { if (!busy) closeDrawer() }}
        title={
          drawer?.mode === 'ingredient'
            ? drawer.item
              ? 'Edit ingredient'
              : 'Add ingredient'
            : drawer?.mode === 'correction'
              ? 'Correct stock movement'
              : 'Manage stock'
        }
      >

        {!loading && !error && drawer?.mode === 'ingredient' && (
          <IngredientForm
            item={drawer.item}
            onSuccess={saved}
            onBusyChange={setBusy}
          />
        )}

        {!loading && !error && ['movement', 'correction'].includes(
          drawer?.mode
        ) && (
          <StockMovementForm
            ingredients={ingredients}
            initialType={drawer.type}
            initialIngredient={drawer.ingredient}
            movement={drawer.movement}
            onSuccess={saved}
            onBusyChange={setBusy}
          />
        )}

      </Drawer>

    </div>
  )
}

