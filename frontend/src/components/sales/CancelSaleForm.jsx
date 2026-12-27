import { useState } from 'react'

import {
  AlertTriangle,
  ShieldCheck,
  Ban,
  RotateCcw,
  LoaderCircle,
} from 'lucide-react'

import { salesApi } from '../../api/sales'
import { money } from '../../utils/format'

const reasons = [
  'Customer cancelled',
  'Incorrect order entry',
  'Duplicate transaction',
  'Quality complaint',
  'Payment issue',
  'Restaurant cancelled',
  'Other',
]

const inputClass =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-500'

export default function CancelSaleForm({

  order,

  onSuccess,

  onBusyChange,

}) {

  const [status, setStatus] =
    useState('CANCELLED')

  const [reason, setReason] =
    useState('Customer cancelled')

  const [customReason, setCustomReason] =
    useState('')

  const [confirmed, setConfirmed] =
    useState(false)

  const [saving, setSaving] =
    useState(false)

  const [error, setError] =
    useState('')

  const isRefund = status === 'REFUNDED'

  const actualReason = reason === 'Other'
    ? customReason.trim()
    : reason

  const isEditable = [
    'COMPLETED',
    'PENDING',
  ].includes(order.status)

  const canSubmit =

    isEditable &&

    (!isRefund || order.status === 'COMPLETED') &&

    confirmed &&

    actualReason.length > 0 &&

    actualReason.length <= 500 &&

    !saving

  const handleSubmit = async (event) => {

    event.preventDefault()

    if (!canSubmit) return

    setError('')

    setSaving(true)

    onBusyChange?.(true)

    let result = null

    try {

      result = await salesApi.updateOrderStatus(

        order.id,

        {
          status,

          reason: actualReason,

          inventory_treatment:
            'NO_STOCK_CHANGE',
        }

      )

    } catch (err) {

      setError(

        err.response?.data?.message ||

        err.response?.data?.error ||

        'Unable to update order status'

      )

    } finally {

      setSaving(false)

      onBusyChange?.(false)

    }

    if (result?.status === 'success') {

      onSuccess?.(result.data)

    }

  }

  return (

    <form
      onSubmit={handleSubmit}
      className="space-y-6"
    >

      {/* Order summary */}

      <section className="rounded-xl border border-slate-200 bg-slate-50 p-5">

        <div className="flex items-center justify-between">

          <h3 className="font-semibold">

            Order #{order.id}

          </h3>

          <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-700">

            {order.status}

          </span>

        </div>

        <p className="mt-2 text-sm text-slate-500">

          {order.external_order_id}

        </p>

        <div className="mt-5 grid grid-cols-2 gap-4">

          <div>

            <p className="text-xs text-slate-500">

              Net Sales

            </p>

            <p className="mt-1 text-xl font-bold">

              {money(order.net_sales)}

            </p>

          </div>

          <div>

            <p className="text-xs text-slate-500">

              Food Cost

            </p>

            <p className="mt-1 text-xl font-bold">

              {money(order.food_cost)}

            </p>

          </div>

        </div>

      </section>

      {/* Action selection */}

      <section className="space-y-3">

        <h3 className="text-sm font-semibold">

          Select Action

        </h3>

        {[
          {
            value: 'CANCELLED',
            title: 'Cancel Order',
            description:
              'Close an incorrect or cancelled transaction.',
            icon: Ban,
          },

          ...(order.status === 'COMPLETED'
            ? [{
                value: 'REFUNDED',
                title: 'Record Full Refund',
                description:
                  'Record a fully refunded completed order.',
                icon: RotateCcw,
              }]
            : []),

        ].map((item) => {

          const Icon = item.icon

          return (

            <label
              key={item.value}
              className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 ${
                status === item.value
                  ? 'border-red-300 bg-red-50'
                  : 'border-slate-200'
              }`}
            >

              <input
                type="radio"
                name="order_status"
                value={item.value}
                checked={status === item.value}
                disabled={saving || !isEditable}
                onChange={(e) => {

                  setStatus(e.target.value)

                  setConfirmed(false)

                  setError('')

                }}
                className="accent-red-600"
              />

              <div className="rounded-lg bg-white p-2 text-red-600">

                <Icon size={20} />

              </div>

              <div>

                <p className="text-sm font-semibold">

                  {item.title}

                </p>

                <p className="mt-1 text-xs text-slate-500">

                  {item.description}

                </p>

              </div>

            </label>

          )

        })}

      </section>

      {/* Reason */}

      <label className="space-y-2">

        <span className="block text-sm font-medium">

          Reason for Modification

        </span>

        <select
          value={reason}
          disabled={saving}
          onChange={(e) => {

            setReason(e.target.value)

            setConfirmed(false)

          }}
          className={inputClass}
        >

          {reasons.map((item) => (

            <option
              key={item}
              value={item}
            >

              {item}

            </option>

          ))}

        </select>

      </label>

      {reason === 'Other' && (

        <textarea
          required
          rows={3}
          maxLength={500}
          disabled={saving}
          value={customReason}
          onChange={(e) => {

            setCustomReason(e.target.value)

            setConfirmed(false)

          }}
          placeholder="Explain the reason..."
          className={inputClass}
        />

      )}

      {/* Financial consequences */}

      <section className="rounded-xl border border-amber-200 bg-amber-50 p-5">

        <h3 className="flex items-center gap-2 font-semibold text-amber-900">

          <AlertTriangle size={21} />

          Impact of This Action

        </h3>

        <div className="mt-4 space-y-3 text-sm">

          <div className="flex justify-between">

            <span>New Order Status</span>

            <strong className="text-red-600">

              {status}

            </strong>

          </div>

          <div className="flex justify-between">

            <span>Completed Sales Adjustment</span>

            <strong className="text-red-600">

              {money(
                order.status === 'COMPLETED'
                  ? -Number(order.net_sales)
                  : 0
              )}

            </strong>

          </div>

          <div className="flex justify-between">

            <span>Inventory Quantities</span>

            <strong>

              Unchanged

            </strong>

          </div>

          <div className="flex justify-between">

            <span>Original Order Record</span>

            <strong>

              Retained

            </strong>

          </div>

        </div>

        <p className="mt-4 border-t border-amber-200 pt-3 text-xs text-amber-800">

          Food already prepared or served must not

          automatically be returned to ingredient

          inventory.

        </p>

      </section>

      {isRefund && (

        <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-700">

          This action records a refund in FoodPulse.

          It does not initiate a payment refund through

          Swiggy, Zomato or any payment gateway.

        </div>

      )}

      {/* Audit information */}

      <div className="flex gap-3 rounded-lg bg-slate-100 p-4 text-sm text-slate-600">

        <ShieldCheck
          size={22}
          className="shrink-0 text-teal-600"
        />

        <p>

          This action will be recorded in the activity

          history with your user ID, reason, timestamp

          and previous order status.

        </p>

      </div>

      {/* Confirmation */}

      <label className="flex items-start gap-3 text-sm text-slate-600">

        <input
          type="checkbox"
          checked={confirmed}
          disabled={saving || !isEditable}
          onChange={(e) =>
            setConfirmed(e.target.checked)
          }
          className="mt-1 accent-red-600"
        />

        I confirm this status change and understand

        that inventory will remain unchanged.

      </label>

      {!isEditable && (

        <p className="text-sm text-red-600">

          This order is already closed and cannot

          be modified.

        </p>

      )}

      {error && (

        <p
          role="alert"
          className="rounded-lg bg-red-50 p-3 text-sm text-red-600"
        >

          {error}

        </p>

      )}

      <button
        type="submit"
        disabled={!canSubmit}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-3 font-semibold text-white hover:bg-red-700 disabled:opacity-40"
      >

        {saving ? (

          <>

            <LoaderCircle
              size={18}
              className="animate-spin"
            />

            Processing...

          </>

        ) : (

          <>

            {isRefund
              ? <RotateCcw size={18} />
              : <Ban size={18} />}

            {isRefund
              ? 'Confirm Full Refund'
              : 'Confirm Cancellation'}

          </>

        )}

      </button>

    </form>

  )

}