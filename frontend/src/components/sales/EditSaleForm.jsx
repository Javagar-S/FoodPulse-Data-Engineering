import { useState } from 'react'
import { AlertCircle, LoaderCircle, Save } from 'lucide-react'

import { salesApi } from '../../api/sales'

const inputClass =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-500'

export default function EditSaleForm({
  order,
  channels = [],
  onSuccess,
  onBusyChange,
}) {
  const originalReference = order.external_order_id ?? ''
  const originalChannel = String(
    order.channel_id ??
    channels.find((item) =>
      item.code === order.channel_code ||
      item.name === order.channel
    )?.id ?? ''
  )
  const originalOrderType = order.order_type ?? ''

  const [reference, setReference] = useState(originalReference)
  const [channelId, setChannelId] = useState(originalChannel)
  const [orderType, setOrderType] = useState(originalOrderType)
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const isEditable = ['COMPLETED', 'PENDING'].includes(order.status)
  const orderTypes = [...new Set([
    originalOrderType,
    'DINE_IN',
    'TAKEAWAY',
    'DELIVERY',
  ].filter(Boolean))]

  const changes = {}

  if (reference.trim() !== originalReference) {
    changes.external_order_id = reference.trim()
  }

  if (channelId && channelId !== originalChannel) {
    changes.channel_id = Number(channelId)
  }

  if (orderType && orderType !== originalOrderType) {
    changes.order_type = orderType
  }

  const hasChanges = Object.keys(changes).length > 0
  const canSubmit =
    isEditable &&
    hasChanges &&
    reason.trim().length > 0 &&
    reason.trim().length <= 500 &&
    !saving

  const handleSubmit = async (event) => {
    event.preventDefault()

    if (!canSubmit) return

    setError('')
    setSaving(true)
    onBusyChange?.(true)

    let result = null

    try {
      result = await salesApi.updateOrder(order.id, {
        ...changes,
        reason: reason.trim(),
      })

      if (result?.status !== 'success') {
        throw new Error(result?.message || result?.error || 'Order update was not confirmed.')
      }
    } catch (err) {
      setError(
        err.response?.data?.message ||
        err.response?.data?.error ||
        err.message ||
        'Unable to update order details.'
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
    <form onSubmit={handleSubmit} className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold">Order #{order.id}</h3>
          <span className="rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-700">
            {order.status}
          </span>
        </div>
        <p className="mt-2 text-sm text-slate-500">
          Update transaction details without directly changing line items,
          inventory or payment status.
        </p>
      </section>

      <label className="block space-y-2">
        <span className="text-sm font-medium">Order reference</span>
        <input
          type="text"
          value={reference}
          disabled={saving || !isEditable}
          onChange={(event) => setReference(event.target.value)}
          placeholder="External order reference"
          className={inputClass}
        />
      </label>

      <label className="block space-y-2">
        <span className="text-sm font-medium">Sales channel</span>
        <select
          value={channelId}
          disabled={saving || !isEditable}
          onChange={(event) => setChannelId(event.target.value)}
          className={inputClass}
        >
          {!channels.some((item) => String(item.id) === channelId) && (
            <option value={channelId}>
              {order.channel || 'Keep existing channel'}
            </option>
          )}
          {channels.map((item) => (
            <option key={item.id} value={String(item.id)}>
              {item.name}
            </option>
          ))}
        </select>
      </label>

      <label className="block space-y-2">
        <span className="text-sm font-medium">Order type</span>
        <select
          value={orderType}
          disabled={saving || !isEditable}
          onChange={(event) => setOrderType(event.target.value)}
          className={inputClass}
        >
          {!orderType && <option value="">Keep existing order type</option>}
          {orderTypes.map((type) => (
            <option key={type} value={type}>
              {type.replaceAll('_', ' ')}
            </option>
          ))}
        </select>
      </label>

      <label className="block space-y-2">
        <span className="text-sm font-medium">Reason for modification</span>
        <textarea
          required
          rows={3}
          maxLength={500}
          value={reason}
          disabled={saving || !isEditable}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Explain why the order details are being changed..."
          className={inputClass}
        />
        <span className="block text-xs text-slate-500">
          {reason.length}/500 characters
        </span>
      </label>

      {!isEditable && (
        <p className="text-sm text-red-600">
          This order is closed and cannot be edited.
        </p>
      )}

      {error && (
        <div role="alert" className="flex gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          <AlertCircle size={18} className="shrink-0" />
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={!canSubmit}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-teal-600 px-4 py-3 font-semibold text-white hover:bg-teal-700 disabled:opacity-40"
      >
        {saving ? (
          <>
            <LoaderCircle size={18} className="animate-spin" />
            Saving...
          </>
        ) : (
          <>
            <Save size={18} />
            Save Changes
          </>
        )}
      </button>
    </form>
  )
}
