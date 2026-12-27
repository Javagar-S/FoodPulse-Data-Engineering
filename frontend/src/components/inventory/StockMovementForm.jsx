
import { useState } from 'react'

import { stockApi } from '../../api/stock'
import { money } from '../../utils/format'

import QuantityControl from '../common/QuantityControl'
import SearchableSelect from '../common/SearchableSelect'

const wastageReasons = [
  'Expired',
  'Spoiled',
  'Overproduction',
  'Preparation waste',
  'Storage issue',
  'Spillage',
  'Other',
]

export default function StockMovementForm({
  ingredients,
  initialType = 'PURCHASE',
  initialIngredient,
  movement,
  onSuccess,
  onBusyChange,
}) {
  const initial = ingredients.find(i =>
    String(i.id) === String(
      movement?.ingredient_id ||
      initialIngredient?.id
    )
  ) || ingredients.find(i => i.is_active)

  const [ingredientId, setIngredientId] =
    useState(initial?.id || '')

  const [type, setType] =
    useState(movement?.movement_type || initialType)

  const [quantity, setQuantity] =
    useState(movement?.quantity ?? 1)

  const [cost, setCost] = useState(
    movement?.unit_cost ??
    initial?.cost_per_unit ?? 0
  )

  const [reason, setReason] = useState(
    movement?.reason || ''
  )

  const [supplier, setSupplier] = useState('')
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')

  const [correctionReason, setCorrectionReason] =
    useState('Incorrect quantity')

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const ingredient = ingredients.find(
    i => String(i.id) === String(ingredientId)
  )

  const stock = Number(ingredient?.current_stock || 0)

  const inbound = [
    'PURCHASE',
    'ADJUSTMENT_IN',
  ].includes(type)

  const sign = inbound ? 1 : -1

  const delta = movement
    ? (quantity - movement.quantity) * sign
    : quantity * sign

  const nextStock = Number(
    (stock + delta).toFixed(4)
  )

  const effectiveCost = movement
    ? type === 'PURCHASE'
      ? cost
      : movement.unit_cost
    : type === 'PURCHASE'
      ? cost
      : Number(ingredient?.cost_per_unit || 0)

  const step = ingredient?.unit === 'piece'
    ? 1
    : 0.0001

  const maxQuantity = movement
    ? inbound
      ? Math.max(
          100,
          quantity,
          movement.quantity
        )
      : Number(
          (stock + movement.quantity).toFixed(4)
        )
    : inbound
      ? Math.max(100, quantity)
      : stock

  const invalid =
    !ingredient?.is_active ||
    !Number.isFinite(Number(quantity)) ||
    !Number.isFinite(Number(cost)) ||
    Number(cost) < 0 ||
    (movement && !correctionReason.trim()) ||
    quantity <= 0 ||
    nextStock < 0 ||
    (
      type === 'WASTAGE' &&
      !wastageReasons.includes(reason)
    ) ||
    (
      type.startsWith('ADJUSTMENT') &&
      !reason
    ) ||
    (
      ingredient?.unit === 'piece' &&
      !Number.isInteger(quantity)
    )

  const selectIngredient = id => {
    const selected = ingredients.find(
      i => String(i.id) === String(id)
    )

    setIngredientId(id)
    setCost(Number(selected?.cost_per_unit || 0))
    setQuantity(1)
  }

  const submit = async e => {
    e.preventDefault()

    if (invalid || saving) return

    setSaving(true)
    onBusyChange(true)
    setError('')

    try {
      if (movement) {
        await stockApi.correctMovement(
          movement.id,
          {
            quantity,
            unit_cost: cost,
            reason,
            correction_reason: correctionReason,
            expected_quantity: movement.quantity,
            ...(movement.unit_cost == null ? {} : { expected_unit_cost: movement.unit_cost }),
          }
        )
      } else {
        await stockApi.recordMovement({
          ingredient_id: Number(ingredientId),
          movement_type: type,
          quantity,
          unit_cost: cost,
          reason,
          supplier,
          reference,
          notes,
        })
      }

      onSuccess()

    } catch (err) {
      setError(
        err.response?.data?.error ||
        'Unable to save stock movement'
      )
    } finally {
      setSaving(false)
      onBusyChange(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">

      <fieldset disabled={saving} className="space-y-5">

        {!movement ? (
          <SearchableSelect
            label="Choose ingredient"
            value={ingredientId}
            onChange={selectIngredient}
            options={ingredients
              .filter(i => i.is_active)
              .map(i => ({
                value: i.id,
                label: `${i.name} — ${i.current_stock} ${i.unit}`,
              }))}
          />
        ) : (
          <h3 className="font-semibold">
            {ingredient?.name}
          </h3>
        )}

        {!movement && (
          <label className="block text-sm font-medium">

            Movement type

            <select
              value={type}
              onChange={e => {
                setType(e.target.value)
                setReason('')
              }}
              className="mt-2 w-full rounded-lg border p-3"
            >
              <option value="PURCHASE">
                Purchase / Stock received
              </option>
              <option value="WASTAGE">
                Record wastage
              </option>
              <option value="ADJUSTMENT_IN">
                Increase stock — correction
              </option>
              <option value="ADJUSTMENT_OUT">
                Reduce stock — correction
              </option>
            </select>

          </label>
        )}

        {ingredient && (
          <div className="rounded-lg bg-slate-100 p-4 text-sm">
            Available stock:
            <strong className="ml-2">
              {stock} {ingredient.unit}
            </strong>
          </div>
        )}

        <section className="space-y-3">

          <label className="font-medium">
            {movement
              ? 'Corrected quantity'
              : 'Movement quantity'}
          </label>

          <div className="flex flex-wrap gap-2">
            {[0.5, 1, 2, 5, 10, 25]
              .filter(q =>
                q <= maxQuantity &&
                (
                  ingredient?.unit !== 'piece' ||
                  Number.isInteger(q)
                )
              )
              .map(q => (
                <button
                  type="button"
                  key={q}
                  onClick={() => setQuantity(q)}
                  className="rounded-lg border px-3 py-2 text-sm hover:bg-brand-50"
                >
                  {q} {ingredient?.unit}
                </button>
              ))}
          </div>

          {maxQuantity >= (
            ingredient?.unit === 'piece' ? 1 : 0.0001
          ) ? (
            <QuantityControl
              value={quantity}
              onChange={setQuantity}
              min={
                ingredient?.unit === 'piece'
                  ? 1
                  : 0.0001
              }
              max={maxQuantity}
              step={step}
              unit={ingredient?.unit}
              showSlider
            />
          ) : (
            <p className="text-sm text-red-600">
              No available stock for this movement.
            </p>
          )}

        </section>

        {type === 'PURCHASE' && (

          <section className="space-y-3">

            <label>Actual purchase price per unit</label>

            <QuantityControl
              value={cost}
              onChange={setCost}
              min={0}
              max={Math.max(10000, cost)}
              step={0.01}
              unit="₹"
            />

            {!movement && (
              <>
                <label className="block text-sm">
                  Supplier name (optional)

                  <input
                    value={supplier}
                    maxLength={100}
                    onChange={e =>
                      setSupplier(e.target.value)
                    }
                    className="mt-2 w-full rounded-lg border p-3"
                  />
                </label>

                <label className="block text-sm">
                  Invoice reference (optional)

                  <input
                    value={reference}
                    maxLength={50}
                    onChange={e =>
                      setReference(e.target.value)
                    }
                    className="mt-2 w-full rounded-lg border p-3"
                  />
                </label>
              </>
            )}

          </section>
        )}

        {(type === 'WASTAGE' ||
          type.startsWith('ADJUSTMENT')) && (

          <label className="block text-sm font-medium">
            Reason

            <select
              required
              value={reason}
              onChange={e => setReason(e.target.value)}
              className="mt-2 w-full rounded-lg border p-3"
            >
              <option value="">Select reason</option>

              {(type === 'WASTAGE'
                ? wastageReasons
                : [
                    'Physical stock count',
                    'Incorrect stock entry',
                    'Order correction',
                    'Supplier return',
                    'Other',
                  ]
              ).map(r => (
                <option key={r}>{r}</option>
              ))}

            </select>
          </label>
        )}

        {movement ? (
          <label className="block text-sm">
            Correction reason

            <select
              value={correctionReason}
              onChange={e =>
                setCorrectionReason(e.target.value)
              }
              className="mt-2 w-full rounded-lg border p-3"
            >
              <option>Incorrect quantity</option>
              <option>Incorrect unit cost</option>
              <option>Incorrect wastage reason</option>
              <option>Data entry correction</option>
            </select>
          </label>
        ) : (
          <label className="block text-sm">
            Additional notes (optional)

            <textarea
              rows={2}
              maxLength={200}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="mt-2 w-full rounded-lg border p-3"
            />
          </label>
        )}

      </fieldset>

      <section className="space-y-3 rounded-xl bg-slate-50 p-4">

        <div className="flex justify-between">
          <span>Stock before</span>
          <strong>{stock} {ingredient?.unit}</strong>
        </div>

        <div className="flex justify-between">
          <span>Stock after</span>

          <strong className={
            nextStock < 0
              ? 'text-red-600'
              : nextStock <= ingredient?.reorder_level
                ? 'text-amber-700'
                : 'text-green-700'
          }>
            {nextStock} {ingredient?.unit}
          </strong>
        </div>

        <div className="flex justify-between border-t pt-3">
          <span>
            {type === 'WASTAGE'
              ? 'Estimated financial loss'
              : 'Movement value'}
          </span>

          <strong>{money(quantity * effectiveCost)}</strong>
        </div>

        {nextStock < 0 && (
          <p className="text-sm text-red-600">
            Insufficient stock for this operation.
          </p>
        )}

        {nextStock >= 0 &&
         nextStock <= ingredient?.reorder_level && (
          <p className="text-sm text-amber-700">
            Stock will be at or below the reorder threshold.
          </p>
        )}

        {type === 'PURCHASE' && (
          <p className="text-xs text-slate-500">
            Purchase price is recorded separately from
            the ingredient's standard recipe cost.
          </p>
        )}

      </section>

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={invalid || saving}
        className="w-full rounded-lg bg-brand-600 p-3 font-semibold text-white disabled:opacity-40"
      >
        {saving
          ? 'Saving...'
          : movement
            ? 'Confirm correction'
            : 'Confirm stock movement'}
      </button>

    </form>
  )
}

