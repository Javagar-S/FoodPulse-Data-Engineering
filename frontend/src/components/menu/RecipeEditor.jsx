import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'

import { menuApi } from '../../api/menu'
import { money } from '../../utils/format'

import QuantityControl from '../common/QuantityControl'
import SearchableSelect from '../common/SearchableSelect'

function unitInfo(unit) {
  const normalized = String(unit).toLowerCase()

  if (normalized === 'kg') {
    return { label: 'g', factor: 1000 }
  }

  if (['l', 'litre', 'liter'].includes(normalized)) {
    return { label: 'ml', factor: 1000 }
  }

  return { label: unit, factor: 1 }
}

export default function RecipeEditor({
  item,
  ingredients,
  channels = [],
  onSuccess,
  onBusyChange,
}) {
  const [rows, setRows] = useState(
    item.recipe.map(row => ({
      ingredient_id: row.ingredient_id,
      quantity: Number(row.quantity),
    }))
  )

  const [selected, setSelected] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const [price, setPrice] = useState(
    Number(item.selling_price)
  )

  const [channelId, setChannelId] = useState('')
  const [packaging, setPackaging] = useState(0)

  const selectedChannel = channels.find(
    c => String(c.id) === channelId
  )

  const ingredientMap = new Map(
    ingredients.map(i => [i.id, i])
  )

  const availableIngredients = ingredients.filter(
    i => i.is_active &&
      !rows.some(r => r.ingredient_id === i.id)
  )

  const missingIngredients = rows.some(
    row => !ingredientMap.has(row.ingredient_id)
  )

  const totalCost = rows.reduce((sum, row) => {
    const ingredient = ingredientMap.get(
      row.ingredient_id
    )

    return sum + row.quantity *
      Number(ingredient?.cost_per_unit || 0)
  }, 0)

  const commission =
    price * Number(
      selectedChannel?.commission_rate || 0
    ) / 100

  const profit =
    price - totalCost - commission - packaging

  const addIngredient = () => {
    const ingredient = ingredientMap.get(
      Number(selected)
    )

    if (!ingredient) return

    if (rows.some(r =>
      r.ingredient_id === ingredient.id
    )) return

    setRows(old => [
      ...old,
      {
        ingredient_id: ingredient.id,
        quantity: unitInfo(ingredient.unit).factor === 1000
          ? 0.05
          : 1,
      },
    ])

    setSelected('')
  }

  const changeQuantity = (id, quantity) => {
    setRows(old => old.map(row =>
      row.ingredient_id === id
        ? { ...row, quantity }
        : row
    ))
  }

  const save = async () => {
    if (!rows.length || saving || missingIngredients) {
      return
    }

    setSaving(true)
    onBusyChange?.(true)
    setError('')

    try {
      await menuApi.saveRecipe(
        item.id,
        rows.map(row => ({
          ingredient_id: row.ingredient_id,
          quantity: Number(row.quantity.toFixed(4)),
        }))
      )

      onSuccess()
    } catch (err) {
      setError(
        err.response?.data?.error ||
        'Unable to update recipe'
      )
    } finally {
      setSaving(false)
      onBusyChange?.(false)
    }
  }

  return (
    <div className="space-y-5">

      <fieldset disabled={saving} className="space-y-5">

        <div>
          <h3 className="text-lg font-semibold">
            {item.name}
          </h3>

          <p className="text-sm text-slate-500">
            Ingredients required for one serving
          </p>
        </div>

        <SearchableSelect
          label="Add ingredient"
          value={selected}
          onChange={setSelected}
          options={availableIngredients.map(i => ({
            value: i.id,
            label: `${i.name} · ${money(i.cost_per_unit)}/${i.unit}`,
          }))}
        />

        <button
          type="button"
          disabled={!selected}
          onClick={addIngredient}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-brand-600 p-3 text-brand-700 disabled:opacity-40"
        >
          <Plus size={18} />
          Add ingredient
        </button>

        {rows.map(row => {
          const ingredient = ingredientMap.get(
            row.ingredient_id
          )

          if (!ingredient) return (
            <p key={row.ingredient_id} className="text-red-600">
              Missing ingredient: {row.ingredient_id}
            </p>
          )

          const { label, factor } =
            unitInfo(ingredient.unit)

          const displayQuantity =
            row.quantity * factor

          const lineCost = row.quantity *
            ingredient.cost_per_unit

          return (
            <article
              key={row.ingredient_id}
              className="space-y-3 rounded-xl border p-4"
            >

              <div className="flex justify-between">
                <div>
                  <h4 className="font-semibold">
                    {ingredient.name}
                  </h4>

                  <p className="text-xs text-slate-500">
                    {money(ingredient.cost_per_unit)}
                    {' / '}{ingredient.unit}
                  </p>
                </div>

                <button
                  type="button"
                  aria-label={`Remove ${ingredient.name}`}
                  onClick={() =>
                    setRows(old => old.filter(
                      r => r.ingredient_id !== ingredient.id
                    ))
                  }
                  className="text-red-500"
                >
                  <Trash2 size={18} />
                </button>
              </div>

              <QuantityControl
                value={displayQuantity}
                min={factor === 1000 ? 0.1 : 0.0001}
                max={Math.max(
                  factor === 1000 ? 5000 : 100,
                  displayQuantity
                )}
                step={factor === 1000 ? 1 : 0.1}
                unit={label}
                showSlider
                onChange={value =>
                  changeQuantity(
                    ingredient.id,
                    value / factor
                  )
                }
              />

              <div className="flex justify-between text-sm">
                <span>Ingredient cost</span>
                <strong>{money(lineCost)}</strong>
              </div>

              {ingredient.current_stock < row.quantity && (
                <p className="text-xs text-red-600">
                  Current stock cannot support one serving.
                </p>
              )}

            </article>
          )
        })}

        <div className="rounded-xl bg-brand-50 p-4">
          <p className="text-sm text-brand-700">
            Total preparation cost
          </p>

          <p className="mt-2 text-3xl font-bold">
            {rows.length && !missingIngredients
              ? money(totalCost)
              : '—'}
          </p>
        </div>

        <section className="space-y-4 rounded-xl border p-4">

          <h3 className="font-semibold">
            Profitability simulator
          </h3>

          <p className="text-xs text-slate-500">
            These scenario controls do not change the
            saved selling price.
          </p>

          <QuantityControl
            value={price}
            onChange={setPrice}
            min={1}
            max={Math.max(2000, price)}
            step={1}
            unit="₹"
            showSlider
          />

          <label className="block text-sm">
            Sales channel

            <select
              value={channelId}
              onChange={e =>
                setChannelId(e.target.value)
              }
              className="mt-2 w-full rounded-lg border p-3"
            >
              <option value="">No platform fee</option>

              {channels.map(channel => (
                <option
                  key={channel.id}
                  value={channel.id}
                >
                  {channel.name}
                  {' — '}{channel.commission_rate}%
                </option>
              ))}
            </select>
          </label>

          <label>Packaging expense</label>

          <QuantityControl
            value={packaging}
            onChange={setPackaging}
            min={0}
            max={500}
            step={1}
            unit="₹"
          />

          <div className="flex justify-between">
            <span>Platform commission</span>
            <strong>{money(commission)}</strong>
          </div>

          <div className="flex justify-between">
            <span>Estimated contribution</span>
            <strong className={
              profit < 0 ? 'text-red-600' : 'text-green-700'
            }>
              {rows.length && !missingIngredients
                ? money(profit)
                : '—'}
            </strong>
          </div>

        </section>

      </fieldset>

      {error && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={save}
        disabled={
          saving ||
          !rows.length ||
          missingIngredients
        }
        className="w-full rounded-lg bg-brand-600 p-3 font-semibold text-white disabled:opacity-40"
      >
        {saving ? 'Saving recipe...' : 'Save recipe'}
      </button>

    </div>
  )
}
