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
    useState(() => ['SWIGGY', 'ZOMATO'].includes(channelCode) ? 'DELIVERY' : 'DINE_IN')

  const [category, setCategory] = useState('All')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(12)
  const [mobilePanel, setMobilePanel] = useState('menu')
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

  const pageCount = Math.max(1, Math.ceil(visibleMenu.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const pageItems = visibleMenu.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  const cartItems = activeMenu
    .filter((item) => Number(cart[item.id]) > 0)
    .map((item) => ({
      ...item,
      quantity: cart[item.id],
    }))

  const changeQuantity = (id, difference) => {
    setCart((old) => {
      if (difference > 0 && !old[id] && Object.values(old).filter(q => q > 0).length >= 100) return old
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

  const itemCount = cartItems.reduce((sum, item) => sum + item.quantity, 0)
  const validMoney = value => /^\d+(?:\.\d{1,2})?$/.test(String(value)) && Number(value) <= 10000
  const chargesValid = validMoney(packaging) && validMoney(tax)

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
      setMobilePanel('cart')
      return
    }

    if (!chargesValid) {
      setError('Packaging and tax must be between ₹0 and ₹10,000 with at most two decimal places.')
      setMobilePanel('cart')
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

  const control = 'mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-teal-100'
  const smallButton = 'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-40'

  return (
    <form data-foodpulse-pos onSubmit={submitSale} noValidate className="flex h-full min-h-0 flex-col bg-slate-50">
      <div className="shrink-0 border-b bg-white px-4 py-3 sm:px-5">
        <fieldset disabled={saving} className="grid grid-cols-2 gap-3">
          <label className="min-w-0 text-xs font-semibold text-slate-600">Sales channel
            <select value={channelCode} onChange={e => selectChannel(e.target.value)} className={control} required>
              <option value="">Select channel</option>
              {activeChannels.map(c => <option key={c.id} value={c.code}>{c.name}</option>)}
            </select>
          </label>
          <label className="min-w-0 text-xs font-semibold text-slate-600">Order type
            <select value={orderType} onChange={e => setOrderType(e.target.value)} className={control}>
              <option value="DINE_IN">Dine-in</option><option value="TAKEAWAY">Takeaway</option><option value="DELIVERY">Delivery</option>
            </select>
          </label>
        </fieldset>
        <div className="mt-3 flex gap-2 lg:hidden" aria-label="Sale workspace">
          <button type="button" aria-pressed={mobilePanel === 'menu'} onClick={() => setMobilePanel('menu')} className={`flex-1 rounded-lg py-2 text-sm font-medium ${mobilePanel === 'menu' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'}`}>Browse menu</button>
          <button type="button" aria-pressed={mobilePanel === 'cart'} onClick={() => setMobilePanel('cart')} className={`flex-1 rounded-lg py-2 text-sm font-medium ${mobilePanel === 'cart' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'}`}>Current order ({itemCount})</button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden p-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:p-4">
        <section aria-label="Menu catalog" className={`${mobilePanel === 'menu' ? 'flex' : 'hidden'} min-h-0 min-w-0 flex-col rounded-xl border border-slate-200 bg-white lg:flex`}>
          <div className="shrink-0 border-b p-3">
            <div className="mb-2 flex items-center justify-between gap-2"><h3 className="font-semibold text-slate-900">Select dishes</h3><span className="text-xs text-slate-500">{visibleMenu.length} matching</span></div>
            <fieldset disabled={saving} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
              <div className="relative min-w-0"><Search size={17} className="pointer-events-none absolute left-3 top-3 text-slate-400"/>
                <input aria-label="Search dishes by name or SKU" value={search} onChange={e => {setSearch(e.target.value);setPage(1)}} onKeyDown={e => {if(e.key === 'Enter') e.preventDefault()}} placeholder="Search name or SKU..." className="w-full rounded-lg border border-slate-200 py-2.5 pl-9 pr-2 text-sm focus:border-brand-600 focus:outline-none"/>
              </div>
              <select aria-label="Menu category" value={category} onChange={e => {setCategory(e.target.value);setPage(1)}} className="min-w-0 rounded-lg border border-slate-200 px-2 py-2 text-sm">
                {categories.map(name => <option key={name} value={name}>{name === 'All' ? 'All categories' : name}</option>)}
              </select>
            </fieldset>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            <div className="grid grid-cols-2 gap-2 xl:grid-cols-3">
              {pageItems.map(item => {
                const count = cart[item.id] || 0
                const atLimit = count >= 1000 || (!count && cartItems.length >= 100)
                return <button key={item.id} type="button" disabled={saving || atLimit} onClick={() => changeQuantity(item.id,1)} aria-label={`Add ${item.name}, ${item.category || 'Other'}, ${item.sku || ''}, ${money(item.selling_price)}`} className={`relative flex min-h-[108px] min-w-0 flex-col rounded-lg border p-3 text-left transition hover:border-brand-600 hover:bg-brand-50 disabled:opacity-50 ${count ? 'border-teal-500 bg-teal-50' : 'border-slate-200 bg-white'}`}>
                  <span className="break-words text-sm font-semibold leading-snug text-slate-900">{item.name}</span>
                  <span className="mt-1 break-words text-[11px] text-slate-500">{item.category || 'Other'}{item.sku ? ` · ${item.sku}` : ''}</span>
                  <span className="mt-auto flex items-center justify-between gap-1 pt-2"><strong className="text-sm text-brand-700">{money(item.selling_price)}</strong><span className="flex items-center gap-1 rounded-md bg-white px-1.5 py-1 text-brand-700">{count > 0 && <span className="text-xs font-semibold">{count}</span>}<Plus size={16}/></span></span>
                </button>
              })}
            </div>
            {!pageItems.length && <p className="py-12 text-center text-sm text-slate-500">No matching dishes. Try another search or category.</p>}
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t p-3 text-xs text-slate-600">
            <label className="flex items-center gap-1">Show <select aria-label="Dishes per page" value={pageSize} onChange={e => {setPageSize(Number(e.target.value));setPage(1)}} className="rounded border px-1 py-1">{[6,12,24].map(n => <option key={n}>{n}</option>)}</select></label>
            <span>{visibleMenu.length ? `${(currentPage-1)*pageSize+1}–${Math.min(currentPage*pageSize,visibleMenu.length)} of ${visibleMenu.length}` : '0 dishes'}</span>
            <div className="flex items-center gap-1"><button type="button" className={smallButton} disabled={currentPage<=1} onClick={() => setPage(currentPage-1)}>‹</button><span aria-live="polite">{currentPage}/{pageCount}</span><button type="button" className={smallButton} disabled={currentPage>=pageCount} onClick={() => setPage(currentPage+1)}>›</button></div>
          </div>
        </section>

        <section aria-label="Current order" className={`${mobilePanel === 'cart' ? 'flex' : 'hidden'} min-h-0 min-w-0 flex-col rounded-xl border border-slate-200 bg-white lg:flex`}>
          <div className="flex shrink-0 items-center justify-between gap-2 border-b p-3">
            <div><h3 className="flex items-center gap-2 font-semibold"><ShoppingCart size={19} className="text-brand-700"/>Current order</h3><p className="mt-1 text-xs text-slate-500" aria-live="polite">{itemCount} portions · {cartItems.length} distinct dishes</p></div>
            <button type="button" disabled={saving || !cartItems.length} onClick={clearCart} className="flex items-center gap-1 rounded-lg px-2 py-2 text-xs text-red-600 hover:bg-red-50 disabled:opacity-40"><Trash2 size={15}/>Clear</button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            <fieldset disabled={saving} className="min-w-0 space-y-3">
              {!cartItems.length && <div className="rounded-lg border border-dashed p-5 text-center text-sm text-slate-500">Select a dish to begin your order.</div>}
              <div className="divide-y divide-slate-100">
                {cartItems.map(item => <div key={item.id} className="flex flex-wrap items-center gap-2 py-2.5">
                  <div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold">{item.name}</p><p className="break-words text-[11px] text-slate-500">{item.category || 'Other'}{item.sku ? ` · ${item.sku}` : ''}</p><p className="text-xs font-medium text-brand-700">{money(Number(item.selling_price)*item.quantity)}</p></div>
                  <div className="flex shrink-0 items-center gap-1"><button type="button" aria-label={`Remove one ${item.name}`} onClick={() => changeQuantity(item.id,-1)} className="rounded-md border p-1.5"><Minus size={15}/></button><span className="min-w-7 text-center text-sm font-semibold tabular-nums">{item.quantity}</span><button type="button" aria-label={`Add one ${item.name}`} disabled={item.quantity>=1000} onClick={() => changeQuantity(item.id,1)} className="rounded-md border p-1.5 disabled:opacity-40"><Plus size={15}/></button><button type="button" aria-label={`Remove ${item.name}`} onClick={() => setCart(old => ({...old,[item.id]:0}))} className="rounded-md p-1.5 text-red-500"><Trash2 size={15}/></button></div>
                </div>)}
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <div className="flex justify-between text-sm"><label htmlFor="sale-discount" className="font-medium">Discount</label><strong className="text-brand-700">{discount}%</strong></div>
                <input id="sale-discount" type="range" min="0" max="20" step="1" value={discount} onChange={e => setDiscount(Number(e.target.value))} className="mt-2 w-full accent-teal-600"/>
                <div className="flex flex-wrap gap-1">{[0,5,10,15,20].map(n => <button type="button" key={n} aria-pressed={discount===n} onClick={() => setDiscount(n)} className={`flex-1 rounded px-2 py-1 text-xs ${discount===n?'bg-brand-600 text-white':'bg-slate-100 text-slate-600'}`}>{n}%</button>)}</div>
              </div>
              <details className="rounded-lg border border-slate-200 p-3">
                <summary className="cursor-pointer text-sm font-medium">Additional charges & reference</summary>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <label className="text-xs text-slate-600">Packaging (₹)<input aria-invalid={!validMoney(packaging)} type="number" inputMode="decimal" min="0" max="10000" step="0.01" value={packaging} onChange={e => setPackaging(e.target.value)} onBlur={() => {if(packaging==='')setPackaging(0)}} className={control}/></label>
                  <label className="text-xs text-slate-600">Tax amount (₹)<input aria-invalid={!validMoney(tax)} type="number" inputMode="decimal" min="0" max="10000" step="0.01" value={tax} onChange={e => setTax(e.target.value)} onBlur={() => {if(tax==='')setTax(0)}} className={control}/></label>
                </div>
                {!chargesValid && <p className="mt-2 text-xs text-red-600">Enter amounts from ₹0 to ₹10,000 with up to two decimals.</p>}
                <label className="mt-3 block text-xs text-slate-600">Order reference<input value={reference} maxLength={100} onChange={e => setReference(e.target.value)} className={control}/></label>
              </details>
            </fieldset>
            <details className="mt-3 rounded-lg bg-slate-50 p-3">
              <summary className="cursor-pointer text-sm font-medium"><Receipt size={16} className="mr-1 inline"/> Financial breakdown</summary>
              <div className="mt-3 space-y-2 text-xs">
                {[["Gross amount",gross],["Discount",discountAmount],["Net sales",netSales],["Food cost",foodCost],["Commission",commission],["Packaging",chargesValid?Number(packaging):null],["Tax amount",chargesValid?Number(tax):null],["Contribution profit",chargesValid?profit:null]].map(([label,value]) => <div key={label} className="flex justify-between gap-2"><span className="text-slate-500">{label}</span><strong>{value==null?'—':money(value)}</strong></div>)}
                <div className="flex justify-between"><span className="text-slate-500">Contribution margin</span><strong>{chargesValid && margin!=null ? `${margin.toFixed(2)}%`:'—'}</strong></div>
                <p className="pt-1 text-slate-500">Preview only. Flask calculates final amounts and verifies ingredient stock.</p>
              </div>
            </details>
          </div>
        </section>
      </div>
      <footer className="shrink-0 border-t bg-white px-4 py-3 sm:px-5">
        {error && <div role="alert" className="mb-2 max-h-24 overflow-auto rounded-lg bg-red-50 p-2 text-sm text-red-700">{typeof error==='string'?error:JSON.stringify(error)}</div>}
        {!chargesValid && <p className="mb-2 text-xs text-red-600">Correct packaging or tax in Additional charges before confirming.</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0"><p className="text-xs text-slate-500">Net sales · {itemCount} items</p><p className="text-xl font-bold tabular-nums text-brand-700">{money(netSales)}</p><p className="text-xs text-slate-500">{chargesValid ? `Net sales + tax: ${money(netSales+Number(tax))}` : 'Check additional charges'}</p></div>
          <button type="submit" disabled={saving || !cartItems.length || !selectedChannel || !chargesValid} className="flex min-w-[140px] items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50">{saving?<><LoaderCircle size={18} className="animate-spin"/>Recording...</>:<><ShoppingCart size={18}/>Confirm sale</>}</button>
        </div>
      </footer>
    </form>
  )
}
