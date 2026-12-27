import { useState, useRef } from 'react'

import {
  Plus,
  Minus,
  Search,
  ShoppingCart,
  Trash2,
  LoaderCircle,
  Receipt,
} from 'lucide-react'

import { salesApi } from '../../api/sales'
import QuantityControl from '../common/QuantityControl'
import { money } from '../../utils/format'

export default function SaleForm({
  menu = [],
  channels = [],
  onSuccess,
  onBusyChange,
}) {
  const activeChannels = channels.filter(
    (channel) => channel.is_active
  )

  const activeMenu = menu.filter(
    (item) => item.is_active
  )

  const [channelCode, setChannelCode] = useState(
    activeChannels.find(
      (channel) => channel.code === 'POS'
    )?.code || activeChannels[0]?.code || ''
  )

  const [orderType, setOrderType] =
    useState('DINE_IN')

  const [category, setCategory] = useState('All')
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState({})

  const [discount, setDiscount] = useState(0)
  const [packaging, setPackaging] = useState(0)
  const [tax, setTax] = useState(0)

  const [reference, setReference] = useState(
    () => `FP-${crypto.randomUUID()}`
  )

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const submitLock = useRef(false)

  const categories = [
    'All',
    ...new Set(
      activeMenu.map((item) => item.category || 'Other')
    ),
  ]

  const selectedChannel = activeChannels.find(
    (channel) => channel.code === channelCode
  )

  const visibleMenu = activeMenu.filter((item) => {
    const matchesCategory =
      category === 'All' ||
      (item.category || 'Other') === category

    const matchesSearch =
      `${item.name} ${item.sku || ''}`
        .toLowerCase()
        .includes(search.toLowerCase())

    return matchesCategory && matchesSearch
  })

  const cartItems = activeMenu
    .filter((item) => Number(cart[item.id]) > 0)
    .map((item) => ({
      ...item,
      quantity: cart[item.id],
    }))

  const changeQuantity = (id, difference) => {
    setCart((old) => {
      const next = Math.max(
        0,
        Math.min(1000, (old[id] || 0) + difference)
      )

      return {
        ...old,
        [id]: next,
      }
    })
  }

  const selectChannel = (code) => {
    setChannelCode(code)

    if (['SWIGGY', 'ZOMATO'].includes(code)) {
      setOrderType('DELIVERY')
    } else if (code === 'POS') {
      setOrderType('DINE_IN')
    }
  }

  const gross = cartItems.reduce(
    (total, item) =>
      total +
      Number(item.selling_price) * item.quantity,
    0
  )

  const discountAmount = Number(
    (gross * discount / 100).toFixed(2)
  )

  const netSales = gross - discountAmount

  const commission = selectedChannel
    ? Number((
        netSales *
        Number(selectedChannel.commission_rate) / 100
      ).toFixed(2))
    : null

  const hasFoodCosts =
    cartItems.length > 0 &&
    cartItems.every(
      (item) =>
        item.food_cost != null &&
        Number.isFinite(Number(item.food_cost))
    )

  const foodCost = hasFoodCosts
    ? cartItems.reduce(
        (total, item) =>
          total +
          Number(item.food_cost) * item.quantity,
        0
      )
    : null

  const profit =
    foodCost != null && commission != null
      ? netSales - foodCost - commission - packaging
      : null

  const margin =
    profit != null && netSales > 0
      ? profit / netSales * 100
      : null

  const clearCart = () => {
    setCart({})
    setDiscount(0)
    setPackaging(0)
    setTax(0)
    setError('')
  }

  const submitSale = async (event) => {
    event.preventDefault()

    if (submitLock.current || saving) return

    if (!selectedChannel || !cartItems.length) {
      setError('Select a sales channel and add menu items.')
      return
    }

    if (cartItems.length > 100) {
      setError('An order cannot contain more than 100 items.')
      return
    }

    if (!reference.trim()) {
      setError('An order reference is required.')
      return
    }

    submitLock.current = true
    setSaving(true)
    onBusyChange?.(true)
    setError('')

    try {
      const payload = {
        channel_code: channelCode,
        order_type: orderType,
        external_order_id: reference.trim(),
        discount_amount: discountAmount,
        packaging_cost: Number(packaging),
        tax_amount: Number(tax),

        items: cartItems.map((item) => ({
          menu_item_id: Number(item.id),
          quantity: Number(item.quantity),
        })),
      }

      const result = await salesApi.createOrder(payload)

      if (result.status !== 'success' || !result.data) {
        throw new Error('Unexpected order response')
      }

      onSuccess?.(result.data)

    } catch (err) {
      setError(
        err.response?.data?.message ||
        err.response?.data?.error ||
        'Sale could not be confirmed. Check the transaction history before retrying.'
      )
    } finally {
      submitLock.current = false
      setSaving(false)
      onBusyChange?.(false)
    }
  }

  const control =
    'mt-1 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm outline-none focus:border-brand-600'

  return (
    <form onSubmit={submitSale} className="space-y-5">

      <fieldset disabled={saving} className="space-y-5">

        {/* ORDER SETTINGS */}

        <div className="grid gap-3 sm:grid-cols-2">

          <label className="text-sm font-medium">
            Sales channel

            <select
              value={channelCode}
              onChange={(e) => selectChannel(e.target.value)}
              className={control}
              required
            >
              <option value="">Select channel</option>

              {activeChannels.map((channel) => (
                <option
                  key={channel.id}
                  value={channel.code}
                >
                  {channel.name}
                </option>
              ))}

            </select>
          </label>

          <label className="text-sm font-medium">
            Order type

            <select
              value={orderType}
              onChange={(e) => setOrderType(e.target.value)}
              className={control}
            >
              <option value="DINE_IN">Dine-in</option>
              <option value="TAKEAWAY">Takeaway</option>
              <option value="DELIVERY">Delivery</option>
            </select>
          </label>

        </div>

        <label className="block text-sm font-medium">
          Order reference

          <input
            type="text"
            value={reference}
            maxLength={100}
            required
            onChange={(e) => setReference(e.target.value)}
            className={control}
          />
        </label>

        {/* MENU SEARCH */}

        <div className="relative">

          <Search
            size={18}
            className="absolute left-3 top-3 text-slate-400"
          />

          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search dishes..."
            className="w-full rounded-lg border border-slate-200 py-3 pl-10 pr-3"
          />

        </div>

        {/* FOOD CATEGORIES */}

        <div className="flex flex-wrap gap-2">

          {categories.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setCategory(name)}
              className={`rounded-lg px-3 py-2 text-xs font-medium ${
                category === name
                  ? 'bg-brand-600 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {name}
            </button>
          ))}

        </div>

        {/* MENU CARDS */}

        <div className="grid grid-cols-2 gap-3">

          {visibleMenu.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => changeQuantity(item.id, 1)}
              className="rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-brand-500 hover:bg-brand-50"
            >

              <p className="font-semibold">
                {item.name}
              </p>

              <p className="mt-1 text-xs text-slate-500">
                {item.category}
              </p>

              <div className="mt-3 flex items-center justify-between">

                <span className="font-bold text-brand-700">
                  {money(item.selling_price)}
                </span>

                <Plus size={18} className="text-brand-600" />

              </div>

            </button>
          ))}

        </div>

        {!visibleMenu.length && (
          <p className="rounded-lg bg-slate-50 p-4 text-center text-sm text-slate-500">
            No matching menu items.
          </p>
        )}

        {/* CURRENT ORDER */}

        <section className="rounded-xl border border-slate-200 p-4">

          <div className="mb-4 flex items-center justify-between">

            <h3 className="flex items-center gap-2 font-semibold">
              <ShoppingCart size={20} />
              Current order
            </h3>

            <button
              type="button"
              onClick={clearCart}
              className="flex items-center gap-1 text-sm text-red-600"
            >
              <Trash2 size={16} />
              Clear
            </button>

          </div>

          {!cartItems.length && (
            <p className="py-6 text-center text-sm text-slate-500">
              Select dishes to add them to your order.
            </p>
          )}

          {cartItems.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-3 border-b border-slate-100 py-4"
            >

              <div className="flex-1">

                <p className="text-sm font-semibold">
                  {item.name}
                </p>

                <p className="text-xs text-slate-500">
                  {money(
                    item.selling_price * item.quantity
                  )}
                </p>

              </div>

              <button
                type="button"
                aria-label={`Remove one ${item.name}`}
                onClick={() => changeQuantity(item.id, -1)}
                className="rounded-lg border p-2"
              >
                <Minus size={15} />
              </button>

              <span className="font-semibold">
                {item.quantity}
              </span>

              <button
                type="button"
                aria-label={`Add one ${item.name}`}
                disabled={item.quantity >= 1000}
                onClick={() => changeQuantity(item.id, 1)}
                className="rounded-lg border p-2"
              >
                <Plus size={15} />
              </button>

              <button
                type="button"
                aria-label={`Remove ${item.name}`}
                onClick={() =>
                  setCart((old) => ({
                    ...old,
                    [item.id]: 0,
                  }))
                }
                className="text-red-500"
              >
                <Trash2 size={16} />
              </button>

            </div>
          ))}

        </section>

        {/* DISCOUNT */}

        <section className="space-y-3">

          <div className="flex items-center justify-between">

            <label htmlFor="sale-discount" className="font-medium">
              Discount
            </label>

            <span className="font-bold text-brand-700">
              {discount}%
            </span>

          </div>

          <input
            id="sale-discount"
            type="range"
            min="0"
            max="20"
            step="1"
            value={discount}
            onChange={(e) => setDiscount(Number(e.target.value))}
            className="w-full accent-teal-600"
          />

          <div className="flex justify-between text-xs text-slate-500">

            {[0, 5, 10, 15, 20].map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setDiscount(value)}
              >
                {value}%
              </button>
            ))}

          </div>

        </section>

        {/* ADDITIONAL COSTS */}

        <div className="grid gap-4 sm:grid-cols-2">

          <div className="space-y-2">

            <p className="text-sm font-medium">
              Packaging cost
            </p>

            <QuantityControl
              value={packaging}
              onChange={setPackaging}
              min={0}
              max={10000}
              step={1}
              unit="₹"
            />

          </div>

          <div className="space-y-2">

            <p className="text-sm font-medium">
              Tax amount
            </p>

            <QuantityControl
              value={tax}
              onChange={setTax}
              min={0}
              max={10000}
              step={1}
              unit="₹"
            />

          </div>

        </div>

      </fieldset>

      {/* AUTOMATIC PROFIT CALCULATION */}

      <section className="space-y-3 rounded-xl bg-slate-50 p-5">

        <h3 className="flex items-center gap-2 font-semibold">
          <Receipt size={20} />
          Order financial preview
        </h3>

        {[
          ['Gross amount', gross],
          ['Discount', discountAmount],
          ['Net sales', netSales],
          ['Food cost', foodCost],
          ['Commission', commission],
          ['Packaging', packaging],
          ['Tax amount', tax],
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

          <div className="flex justify-between">

            <span className="font-semibold">
              Contribution profit
            </span>

            <span className={`text-xl font-bold ${
              profit != null && profit < 0
                ? 'text-red-600'
                : 'text-brand-700'
            }`}>
              {money(profit)}
            </span>

          </div>

          <div className="mt-2 flex justify-between text-sm">

            <span className="text-slate-500">
              Contribution margin
            </span>

            <span className="font-semibold">
              {margin == null
                ? '—'
                : `${margin.toFixed(2)}%`}
            </span>

          </div>

        </div>

        <p className="text-xs text-slate-500">
          Preview only. Flask calculates the final amounts
          and verifies available ingredient stock.
        </p>

      </section>

      {/* ERROR MESSAGE */}

      {error && (
        <div
          role="alert"
          className="rounded-lg bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {/* SAVE ORDER */}

      <button
        type="submit"
        disabled={
          saving ||
          !cartItems.length ||
          !selectedChannel
        }
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 py-3.5 font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
      >

        {saving ? (
          <>
            <LoaderCircle className="animate-spin" size={20} />
            Recording sale...
          </>
        ) : (
          <>
            <ShoppingCart size={20} />
            Confirm sale
          </>
        )}

      </button>

    </form>
  )
}