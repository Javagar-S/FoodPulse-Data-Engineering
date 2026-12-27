
import { useState } from 'react'
import QuantityControl from '../common/QuantityControl'
import { stockApi } from '../../api/stock'

export default function IngredientForm({
  item,
  onSuccess,
  onBusyChange,
}) {
  const [form, setForm] = useState({
    name: item?.name || '',
    unit: item?.unit || 'kg',
    cost_per_unit: item?.cost_per_unit ?? 0,
    reorder_level: item?.reorder_level ?? 5,
    is_active: item?.is_active ?? true,
  })

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const update = (key, value) =>
    setForm(old => ({ ...old, [key]: value }))

  const submit = async e => {
    e.preventDefault()

    if (saving) return

    setSaving(true)
    onBusyChange(true)
    setError('')

    try {
      const result = await stockApi.saveIngredient(
        form,
        item?.id
      )

      onSuccess(result)

    } catch (err) {
      setError(
        err.response?.data?.error ||
        'Unable to save ingredient'
      )
    } finally {
      setSaving(false)
      onBusyChange(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">

      <fieldset disabled={saving} className="space-y-5">

        <label className="block text-sm font-medium">
          Ingredient name

          <input
            required
            maxLength={100}
            placeholder="e.g. Basmati rice"
            value={form.name}
            onChange={e => update('name', e.target.value)}
            className="mt-2 w-full rounded-lg border p-3"
          />
        </label>

        <label className="block text-sm font-medium">
          Measurement unit

          <select
            disabled={Boolean(item)}
            value={form.unit}
            onChange={e => update('unit', e.target.value)}
            className="mt-2 w-full rounded-lg border p-3"
          >
            <option value="kg">Kilograms (kg)</option>
            <option value="litre">Litres (L)</option>
            <option value="piece">Pieces</option>
          </select>
        </label>

        <section className="space-y-3">
          <label className="font-medium">
            Standard cost per {form.unit}
          </label>

          <QuantityControl
            value={form.cost_per_unit}
            onChange={v => update('cost_per_unit', v)}
            min={0}
            max={Math.max(10000, form.cost_per_unit)}
            step={0.01}
            unit="₹"
          />
        </section>

        <section className="space-y-3">

          <label className="font-medium">
            Low-stock alert threshold
          </label>

          <div className="flex flex-wrap gap-2">
            {[1, 5, 10, 20].map(q => (
              <button
                type="button"
                key={q}
                onClick={() => update('reorder_level', q)}
                className="rounded-lg border px-3 py-2 text-sm"
              >
                {q} {form.unit}
              </button>
            ))}
          </div>

          <QuantityControl
            value={form.reorder_level}
            onChange={v => update('reorder_level', v)}
            min={0}
            max={Math.max(100, form.reorder_level)}
            step={form.unit === 'piece' ? 1 : 0.1}
            unit={form.unit}
            showSlider
          />

          <p className="text-xs text-slate-500">
            FoodPulse will flag this ingredient when stock
            reaches or falls below this level.
          </p>

        </section>

        {item && (
          <label className="flex justify-between rounded-lg border p-4">
            Ingredient active

            <input
              type="checkbox"
              checked={form.is_active}
              onChange={e =>
                update('is_active', e.target.checked)
              }
              className="h-5 w-5 accent-teal-600"
            />
          </label>
        )}

      </fieldset>

      {!item && (
        <p className="rounded-lg bg-brand-50 p-3 text-sm">
          New ingredients start with zero stock.
          Record a purchase to add the received quantity.
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      <button
        disabled={saving}
        className="w-full rounded-lg bg-brand-600 p-3 font-medium text-white disabled:opacity-50"
      >
        {saving
          ? 'Saving...'
          : item
            ? 'Save ingredient'
            : 'Create ingredient'}
      </button>

    </form>
  )
}

