import { formatQuantity } from '../utils/quantity'
import { TablePager } from '../components/common/AdaptiveTable'
import { useEffect, useState } from 'react'

import {
  Plus,
  Search,
  Pencil,
  ChefHat,
  RefreshCw,
  LoaderCircle,
} from 'lucide-react'

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts'

import { menuApi } from '../api/menu'
import { salesApi } from '../api/sales'
import { analyticsApi } from '../api/analytics'

import { money, percent, number } from '../utils/format'

import AdaptiveTable from '../components/common/AdaptiveTable'
import Drawer from '../components/common/Drawer'
import MenuItemForm from '../components/menu/MenuItemForm'
import RecipeEditor from '../components/menu/RecipeEditor'

import MenuMatrix from '../components/menu/MenuMatrix'
import { classifyMenu } from '../utils/menuClassification'

export default function Menu() {
  const [recipeSize, setRecipeSize] = useState(() => {
    try { const n = Number(localStorage.getItem('foodpulse.recipe.cards')); return [6,9,12,24].includes(n) ? n : 6 } catch { return 6 }
  })
  const [recipePage, setRecipePage] = useState(1)
  useEffect(() => { try { localStorage.setItem('foodpulse.recipe.cards', String(recipeSize)) } catch { /* unavailable */ } }, [recipeSize])
  const [tab, changeTab] = useState('analytics')
  const [classification, setClassification] = useState('')
  const [dishSearch, setDishSearch] = useState('')
  const [rankingSize, setRankingSize] = useState(8)
  const setTab = value => { changeTab(value); setSearch(''); setStatus(''); setDishSearch(''); setClassification('') }

  const [catalogResult, setCatalogResult] = useState(null)
  const [analyticsResult, setAnalyticsResult] = useState(null)
  const [days, setDays] = useState(30)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [notice, setNotice] = useState('')

  const [drawer, setDrawer] = useState(null)
  const [busy, setBusy] = useState(false)
  const [refresh, setRefresh] = useState(0)

  const catalog = catalogResult?.data ?? { items: [], categories: [], ingredients: [] }
  const channels = catalogResult?.channels ?? []
  const loading = catalogResult?.key !== refresh
  const error = loading ? '' : catalogResult?.error
  const categoryName = catalog.categories.find(c => String(c.id) === category)?.name ?? ''
  const analyticsKey = JSON.stringify([days, categoryName, refresh])
  const analyticsLoading = analyticsResult?.key !== analyticsKey
  const analyticsError = analyticsLoading ? '' : analyticsResult?.error
  const performance = analyticsResult?.rows ?? []

  useEffect(() => {
    let active = true
    Promise.all([menuApi.getCatalog(), salesApi.getChannels()])
      .then(([data, channelData]) => {
        if (!active) return
        if (!Array.isArray(data.items) || !Array.isArray(data.categories) || !Array.isArray(data.ingredients)) {
          throw new Error('Unexpected catalog response')
        }
        setCatalogResult({ key: refresh, data, channels: channelData.data ?? [], error: '' })
      })
      .catch(err => {
        if (active) setCatalogResult({ key: refresh, error: err.response?.data?.error || err.message || 'Unable to retrieve menu data' })
      })
    return () => { active = false }
  }, [refresh])

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    const filters = {
      period: 'custom',
      group: 'daily',
      category: categoryName,
    }
    {
      const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
      }).formatToParts(new Date()).reduce((acc, part) => ({ ...acc, [part.type]: part.value }), {})
      const end = `${today.year}-${today.month}-${today.day}`
      const start = new Date(`${end}T12:00:00Z`)
      start.setUTCDate(start.getUTCDate() - (days - 1))
      filters.start_date = start.toISOString().slice(0, 10)
      filters.end_date = end
    }
    analyticsApi.getDashboard(filters, controller.signal)
      .then(response => {
        if (!active) return
        const data = response.data ?? response
        if (!Array.isArray(data.dishes)) throw new Error('Unexpected historical dashboard response')
        setAnalyticsResult({ key: analyticsKey, rows: data.dishes, error: '' })
      })
      .catch(err => {
        if (active) setAnalyticsResult({ key: analyticsKey, rows: [], error: err.response?.data?.message || err.response?.data?.error || err.message || 'Historical analytics unavailable' })
      })
    return () => { active = false; controller.abort() }
  }, [days, categoryName, analyticsKey])

  const filtered = catalog.items.filter(item => {

    return (
      `${item.name} ${item.sku}`
        .toLowerCase()
        .includes(search.toLowerCase()) &&

      (!category ||
        String(item.category_id) === category) &&

      (!status ||
        (status === 'active' && item.is_active) ||
        (status === 'archived' && !item.is_active) ||
        (status === 'no_recipe' && item.is_active && !item.recipe.length) ||
        (status === 'stock_issue' && item.is_active &&
          item.estimated_available_servings === 0))
    )
  })

  useEffect(() => { setRecipePage(1) }, [category, search, status, recipeSize])
  const currentRecipePage = Math.min(recipePage, Math.max(1, Math.ceil(filtered.length / recipeSize)))
  const recipeCards = filtered.slice((currentRecipePage - 1) * recipeSize, currentRecipePage * recipeSize)

  const displayPerformance = performance
  const ranked = [...displayPerformance].sort((a, b) =>
    Number(b.contribution_profit) - Number(a.contribution_profit)
  )
  const model = classifyMenu(displayPerformance)
  const visiblePerformance = model.items.filter(row => (!classification || row.classification === classification) && String(row.dish_name ?? '').toLowerCase().includes(dishSearch.toLowerCase()))

  const activeItems = catalog.items.filter(
    item => item.is_active
  )

  const saved = () => {
    setDrawer(null)
    setNotice('Menu information updated successfully.')
    setRefresh(old => old + 1)
  }

  const inspectDish = row => {
    const item = catalog.items.find(
      i => String(i.id) === String(row.menu_item_id)
    )

    setDrawer({
      mode: 'details',
      item,
      analytics: row,
    })
  }

  const control =
    'rounded-lg border border-slate-200 bg-white p-3 text-sm'

  return (
    <div className="space-y-6">

      <header className="flex flex-wrap justify-between gap-4">

        <div>
          <p className="text-xs font-semibold tracking-widest text-brand-700">
            MENU INTELLIGENCE
          </p>

          <h1 className="mt-2 text-3xl font-bold">
            Menu & Recipes
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Understand dish profitability, manage prices and
            control preparation costs.
          </p>
        </div>

        <div className="flex items-center gap-2">

          <button
            disabled={loading}
            onClick={() => setRefresh(v => v + 1)}
            className="rounded-lg border bg-white p-3"
            aria-label="Refresh menu"
          >
            <RefreshCw size={18} />
          </button>

          <button
            disabled={loading || Boolean(error)}
            onClick={() =>
              setDrawer({ mode: 'edit', item: null })
            }
            className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-3 font-medium text-white"
          >
            <Plus size={20} />
            Add dish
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

      {error && (
        <p className="rounded-lg bg-red-50 p-4 text-red-700">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">

        {[
          ['analytics', 'Menu analytics'],
          ['menu', 'Manage menu'],
          ['recipes', 'Recipe management'],
        ].map(([value, label]) => (
          <button
            key={value}
            onClick={() => setTab(value)}
            className={`rounded-lg px-4 py-3 text-sm font-medium ${
              tab === value
                ? 'bg-brand-600 text-white'
                : 'border bg-white text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}

      </div>

      {loading && (
        <div className="flex justify-center gap-3 py-12">
          <LoaderCircle className="animate-spin" />
          Loading menu information...
        </div>
      )}

      {!loading && !error && (

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">

          {[
            ['Active dishes', activeItems.length, ''],
            [
              'Missing recipes',
              activeItems.filter(i => !i.recipe.length).length,
              'no_recipe',
            ],
            [
              'Stock unavailable',
              activeItems.filter(
                i => i.estimated_available_servings === 0
              ).length,
              'stock_issue',
            ],
            [
              'Archived dishes',
              catalog.items.filter(i => !i.is_active).length,
              'archived',
            ],
          ].map(([label, value, filter]) => (
            <button
              key={label}
              onClick={() => {
                setTab('menu')
                setStatus(filter || 'active')
                setCategory('')
                setSearch('')
              }}
              className="rounded-xl border bg-white p-5 text-left hover:border-brand-500"
            >
              <p className="text-sm text-slate-500">
                {label}
              </p>

              <p className="mt-3 text-2xl font-bold">
                {number(value)}
              </p>

              <p className="mt-2 text-xs text-brand-700">
                View dishes
              </p>
            </button>
          ))}

        </div>
      )}

      <section className="flex flex-wrap gap-3 rounded-xl border bg-white p-4">

        {tab === 'analytics' ? (
          <select
            value={days}
            onChange={e => setDays(Number(e.target.value))}
            className={control}
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
        ) : (
          <div className="relative flex-1">

            <Search
              size={18}
              className="absolute left-3 top-3.5 text-slate-400"
            />

            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search dishes..."
              className={`${control} w-full pl-10`}
            />

          </div>
        )}

        <select
          value={category}
          onChange={e => setCategory(e.target.value)}
          className={control}
        >
          <option value="">All categories</option>

          {catalog.categories.map(c => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        {tab !== 'analytics' && (
          <select
            value={status}
            onChange={e => setStatus(e.target.value)}
            className={control}
          >
            <option value="">All dishes</option>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="no_recipe">Missing recipe</option>
            <option value="stock_issue">Stock unavailable</option>
          </select>
        )}

      </section>

      {tab === 'analytics' && (

        <div className="space-y-6">

          {analyticsLoading && performance.length > 0 && <p role="status" className="rounded-lg bg-teal-50 p-3 text-sm text-teal-800">Updating historical analytics… Showing previous results.</p>}
          {analyticsLoading && !performance.length ? (
            <p className="py-10 text-center">
              Loading historical performance...
            </p>
          ) : analyticsError ? (
            <p className="rounded-lg bg-amber-50 p-4 text-amber-800">
              {analyticsError}
            </p>
          ) : (
            <>

              <p className="text-xs text-slate-500">
                Historical warehouse analytics (returned dishes) · Changes to
                current recipes do not alter past food costs.
              </p>

              <MenuMatrix
                items={displayPerformance}
                onSelect={inspectDish}
              />

              <section className="rounded-xl border bg-white p-5">

                <h2 className="font-semibold">
                  Top contribution-generating dishes
                </h2>
                <label className="mt-2 flex items-center gap-2 text-sm text-slate-500">Show <select value={rankingSize} onChange={e => setRankingSize(Number(e.target.value))} className="rounded border p-1">{[5,8,10,20].map(n => <option key={n} value={n}>Top {n}</option>)}</select></label>

                <div className="mt-4 overflow-y-auto" style={{ maxHeight: 420 }}>
                  <ResponsiveContainer
                    width="100%"
                    height={Math.max(220, Math.min(rankingSize, ranked.length) * 35 + 45)}
                  >
                    <BarChart
                      layout="vertical"
                      data={ranked.slice(0, rankingSize)}
                    >

                      <CartesianGrid
                        strokeDasharray="3 3"
                      />

                      <XAxis type="number" />

                      <YAxis
                        type="category"
                        dataKey="dish_name"
                        width={110}
                        tick={{ fontSize: 11 }}
                      />

                      <Tooltip formatter={money} />

                      <Bar
                        isAnimationActive={false}
                        dataKey="contribution_profit"
                        name="Contribution profit"
                        fill="#0d9488"
                        cursor="pointer"
                        onClick={entry =>
                          inspectDish(entry.payload ?? entry)
                        }
                      />

                    </BarChart>
                  </ResponsiveContainer>
                </div>

              </section>

              <section className="min-w-0 rounded-xl border bg-white p-5">

                <h2 className="mb-4 font-semibold">
                  Dish performance analysis
                </h2>
                <div className="mb-3 flex flex-wrap gap-2"><input aria-label="Search dish performance" placeholder="Search dishes..." value={dishSearch} onChange={e => setDishSearch(e.target.value)} className={control}/><select aria-label="Classification" value={classification} onChange={e => setClassification(e.target.value)} className={control}><option value="">All classifications</option>{[...new Set(model.items.map(r => r.classification))].map(c => <option key={c}>{c}</option>)}</select></div>
                <p className="text-xs text-slate-500">Table filters do not change the matrix classification thresholds.</p>

                <AdaptiveTable preferenceKey="dish-performance" headings={[
                        'Dish',
                        'Units sold',
                        'Revenue',
                        'Contribution / unit',
                        'Classification',
                      ]} required={['Dish']} resetKey={`${days}:${category}:${classification}:${dishSearch}`}>
                    {visiblePerformance.map(row => (
                      <tr
                        key={row.menu_item_id}
                        className="border-b"
                      >

                        <td className="p-3">
                          <button
                            onClick={() => inspectDish(row)}
                            className="font-medium text-brand-700"
                          >
                            {row.dish_name}
                          </button>
                        </td>

                        <td className="p-3">
                          {number(row.units)}
                        </td>

                        <td className="p-3">
                          {money(row.net_sales)}
                        </td>

                        <td className="p-3">
                          {money(row.profitPerUnit)}
                        </td>

                        <td className="p-3">
                          {row.classification}
                        </td>

                      </tr>
                    ))}
                  </AdaptiveTable>

              </section>

            </>
          )}

        </div>
      )}

      {tab === 'menu' && !loading && !error && (

        <section className="min-w-0 rounded-xl border bg-white p-5">

          <h2 className="mb-4 font-semibold">
            Manage menu · {filtered.length} dishes
          </h2>

          <AdaptiveTable preferenceKey="manage-menu" headings={[
                  'Dish',
                  'Price',
                  'Food cost',
                  'Cost ratio',
                  'Est. servings',
                  'Availability',
                  'Actions',
                ]} required={['Dish','Actions']} resetKey={`${category}:${search}:${status}`}>

              {filtered.map(item => (
                <tr key={item.id} className="border-b">

                  <td className="p-3">
                    <p className="font-medium">{item.name}</p>
                    <p className="text-xs text-slate-400">
                      {item.sku}
                    </p>
                  </td>

                  <td className="p-3">
                    {money(item.selling_price)}
                  </td>

                  <td className="p-3">
                    {money(item.food_cost)}
                  </td>

                  <td className="p-3">
                    {percent(item.food_cost_percentage)}
                  </td>

                  <td className="p-3">
                    {number(item.estimated_available_servings)}
                  </td>

                  <td className={`p-3 ${
                    item.is_active
                      ? 'text-green-700'
                      : 'text-slate-500'
                  }`}>
                    {item.is_active ? 'Active' : 'Archived'}
                  </td>

                  <td className="p-3">

                    <div className="flex gap-4">

                      <button
                        aria-label={`Edit ${item.name}`}
                        onClick={() =>
                          setDrawer({ mode: 'edit', item })
                        }
                        className="text-brand-700"
                      >
                        <Pencil size={18} />
                      </button>

                      <button
                        aria-label={`Recipe for ${item.name}`}
                        onClick={() =>
                          setDrawer({ mode: 'recipe', item })
                        }
                        className="text-brand-700"
                      >
                        <ChefHat size={18} />
                      </button>

                    </div>

                  </td>

                </tr>
              ))}

            </AdaptiveTable>

        </section>
      )}

      {tab === 'recipes' && !loading && !error && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4">
            <div><h2 className="font-semibold">Recipe management</h2><p className="text-xs text-slate-500">{number(filtered.length)} matching dishes · Ingredient quantities per recipe</p></div>
            <label className="flex items-center gap-2 text-sm">Cards per page<select className={control} value={recipeSize} onChange={e => { setRecipeSize(Number(e.target.value)); setRecipePage(1) }}>{[6,9,12,24].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {recipeCards.map(item => (
              <article key={item.id} className="flex min-w-0 flex-col gap-4 rounded-xl border bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3"><h3 className="font-semibold">{item.name}</h3><ChefHat className="shrink-0 text-brand-600" /></div>
                <p className="text-sm text-slate-500">{item.recipe.length} recipe ingredients</p>
                <div className="flex-1 space-y-2">
                  {item.recipe.map(row => <div key={row.ingredient_id} className="flex justify-between gap-3 text-sm"><span>{row.ingredient_name}</span><strong className="shrink-0">{formatQuantity(row.quantity, row.unit, { purpose: 'recipe' })}</strong></div>)}
                  {!item.recipe.length && <p className="text-sm text-amber-700">No recipe configured.</p>}
                </div>
                <div className="flex justify-between gap-2 border-t pt-3"><span>Preparation cost</span><strong>{money(item.food_cost)}</strong></div>
                <button type="button" onClick={() => setDrawer({ mode: 'recipe', item })} className="w-full rounded-lg border border-brand-600 p-3 text-sm text-brand-700 hover:bg-brand-50">{item.recipe.length ? 'Modify recipe' : 'Create recipe'}</button>
              </article>
            ))}
          </div>
          {!filtered.length && <p className="rounded-xl border bg-white p-6 text-center text-sm text-slate-500">No matching recipes.</p>}
          <div className="rounded-xl border bg-white"><TablePager page={currentRecipePage} total={filtered.length} size={recipeSize} onPage={setRecipePage} /></div>
        </section>
      )}

      <Drawer
        open={Boolean(drawer)}
        busy={busy}
        onClose={() => { if (!busy) setDrawer(null) }}
        title={
          drawer?.mode === 'recipe'
            ? 'Recipe management'
            : drawer?.mode === 'details'
              ? 'Dish performance'
              : drawer?.item
                ? 'Edit dish'
                : 'Add dish'
        }
      >

        {drawer?.mode === 'edit' && (
          <MenuItemForm
            key={drawer.item?.id || 'new'}
            item={drawer.item}
            categories={catalog.categories}
            onBusyChange={setBusy}
            onSuccess={saved}
          />
        )}

        {drawer?.mode === 'recipe' && (
          <RecipeEditor
            key={drawer.item.id}
            item={drawer.item}
            ingredients={catalog.ingredients}
            channels={channels}
            onBusyChange={setBusy}
            onSuccess={saved}
          />
        )}

        {drawer?.mode === 'details' && (

          <div className="space-y-5">

            <h3 className="text-xl font-bold">
              {drawer.analytics.dish_name}
            </h3>

            {[
              ['Historical units sold', number(drawer.analytics.units_sold)],
              ['Historical net sales', money(drawer.analytics.net_sales)],
              ['Historical food cost', money(drawer.analytics.total_food_cost)],
              ['Historical contribution', money(drawer.analytics.contribution_profit)],
              ['Historical margin', percent(drawer.analytics.contribution_margin)],
              ['Current selling price', money(drawer.item?.selling_price)],
              ['Current preparation cost', money(drawer.item?.food_cost)],
            ].map(([label, value]) => (
              <div
                key={label}
                className="flex justify-between gap-3 border-b pb-3 text-sm"
              >
                <span className="text-slate-500">
                  {label}
                </span>

                <strong>{value}</strong>
              </div>
            ))}

            {drawer.item && (
              <>

                <button
                  onClick={() =>
                    setDrawer({
                      mode: 'edit',
                      item: drawer.item,
                    })
                  }
                  className="w-full rounded-lg bg-brand-600 p-3 text-white"
                >
                  Review selling price
                </button>

                <button
                  onClick={() =>
                    setDrawer({
                      mode: 'recipe',
                      item: drawer.item,
                    })
                  }
                  className="w-full rounded-lg border p-3"
                >
                  Review recipe costs
                </button>

              </>
            )}

          </div>
        )}

      </Drawer>

    </div>
  )
}
