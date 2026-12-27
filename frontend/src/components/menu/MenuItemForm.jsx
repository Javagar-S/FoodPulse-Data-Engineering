import { useState } from 'react'
import { menuApi } from '../../api/menu'
import { money } from '../../utils/format'
import QuantityControl from '../common/QuantityControl'

export default function MenuItemForm({
  item,
  categories,
  onSuccess,
  onBusyChange,
}) {
  const [form, setForm] = useState({
    name: item?.name || '',
    sku: item?.sku || '',
    category_id:
      item?.category_id ||
      categories.find(c => c.is_active)?.id ||
      '',
    description: item?.description || '',
    selling_price: item?.selling_price || 50,
    is_active: item?.is_active ?? true,
  })

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const update = (key, value) =>
    setForm(old => ({ ...old, [key]: value }))

  const price = Number(form.selling_price)

  const cost = item?.food_cost

  const submit = async (event) => {
    event.preventDefault()

    if (saving) return

    setSaving(true)
    onBusyChange?.(true)
    setError('')

    try {
      const result = await menuApi.saveItem(
        {
          ...form,
          category_id: Number(form.category_id),
          reason: item
            ? 'Menu details modified'
            : 'New dish added',
        },
        item?.id
      )

      onSuccess(result)

    } catch (err) {
      setError(
        err.response?.data?.error ||
        'Unable to save dish'
      )
    } finally {
      setSaving(false)
      onBusyChange?.(false)
    }
  }

  const control =
    'mt-2 w-full rounded-lg border border-slate-200 p-3'

  return (
    <form onSubmit={submit} className="space-y-5">

      <fieldset disabled={saving} className="space-y-5">

        <label className="block text-sm font-medium">
          Dish name

          <input
            required
            maxLength={100}
            value={form.name}
            onChange={e => update('name', e.target.value)}
            className={control}
          />
        </label>

        <label className="block text-sm font-medium">
          Item code / SKU

          <div className="flex items-end gap-2">
            <input
              required
              maxLength={50}
              value={form.sku}
              onChange={e => update('sku', e.target.value)}
              className={control}
            />

            {!item && (
              <button
                type="button"
                onClick={() =>
                  update(
                    'sku',
                    'FP-' + crypto.randomUUID()
                      .slice(0, 8).toUpperCase()
                  )
                }
                className="rounded-lg border p-3 text-sm"
              >
                Generate
              </button>
            )}
          </div>
        </label>

        <label className="block text-sm font-medium">
          Food category

          <select
            required
            value={form.category_id}
            onChange={e =>
              update('category_id', e.target.value)
            }
            className={control}
          >
            <option value="">Select category</option>

            {categories.filter(c => c.is_active).map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <section className="space-y-3">

          <label>Selling price</label>

          <div className="flex flex-wrap gap-2">
            {[30, 50, 80, 100, 150].map(value => (
              <button
                key={value}
                type="button"
                onClick={() =>
                  update('selling_price', value)
                }
                className="rounded-lg border px-3 py-2 text-sm hover:bg-brand-50"
              >
                ₹{value}
              </button>
            ))}
          </div>

          <QuantityControl
            value={price}
            onChange={v => update('selling_price', v)}
            min={0.01}
            max={Math.max(2000, price)}
            step={0.01}
            unit="₹"
            showSlider
          />

          <div className="flex gap-2">
            {[5, 10].map(amount => (
              <button
                key={amount}
                type="button"
                onClick={() =>
                  update('selling_price', price + amount)
                }
                className="rounded-lg border px-3 py-2 text-sm"
              >
                + ₹{amount}
              </button>
            ))}
          </div>

        </section>

        <label className="block text-sm">
          Description (optional)

          <textarea
            value={form.description}
            onChange={e =>
              update('description', e.target.value)
            }
            className={control}
            rows={3}
          />
        </label>

        <label className="flex items-center justify-between rounded-xl border p-4">
          <div>
            <p className="font-medium">Available for sale</p>
            <p className="text-xs text-slate-500">
              Disable to archive the dish from active sales.
            </p>
          </div>

          <input
            type="checkbox"
            checked={form.is_active}
            onChange={e =>
              update('is_active', e.target.checked)
            }
            className="h-5 w-5 accent-teal-600"
          />
        </label>

      </fieldset>

      <div className="space-y-3 rounded-xl bg-brand-50 p-4">

        <h3 className="font-semibold">
          Pricing preview
        </h3>

        <div className="flex justify-between text-sm">
          <span>Preparation cost</span>
          <strong>{money(cost)}</strong>
        </div>

        <div className="flex justify-between text-sm">
          <span>Price less food cost</span>
          <strong>
            {money(cost == null ? null : price - cost)}
          </strong>
        </div>

        {cost == null && (
          <p className="text-xs text-slate-500">
            Configure a recipe to calculate preparation cost.
          </p>
        )}

        <p className="text-xs text-slate-500">
          Excludes commission, packaging and fixed expenses.
        </p>

      </div>

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      <button
        disabled={saving}
        className="w-full rounded-lg bg-brand-600 p-3 font-semibold text-white disabled:opacity-50"
      >
        {saving ? 'Saving...' : item ? 'Save changes' : 'Add dish'}
      </button>

    </form>
  )
}
