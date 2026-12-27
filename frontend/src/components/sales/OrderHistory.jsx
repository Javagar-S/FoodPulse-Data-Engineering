import { useEffect, useState } from 'react'

import {
  History,
  Pencil,
  Ban,
  RotateCcw,
  LoaderCircle,
  AlertCircle,
  ArrowRight,
} from 'lucide-react'

import { activityApi } from '../../api/activity'
import { money } from '../../utils/format'

const actions = {

  UPDATE_ORDER: {
    title: 'Order Updated',
    icon: Pencil,
    color: 'bg-teal-50 text-teal-700',
  },

  CANCEL_ORDER: {
    title: 'Order Cancelled',
    icon: Ban,
    color: 'bg-red-50 text-red-700',
  },

  REFUND_ORDER: {
    title: 'Order Refunded',
    icon: RotateCcw,
    color: 'bg-amber-50 text-amber-700',
  },

}

const fieldLabels = {

  channel_id: 'Sales Channel ID',

  order_type: 'Order Type',

  status: 'Order Status',

  gross_amount: 'Gross Sales',

  discount_amount: 'Discount',

  commission_amount: 'Commission',

  packaging_cost: 'Packaging Cost',

  tax_amount: 'Tax Amount',

  inventory_treatment: 'Inventory Treatment',

}

const financialFields = new Set([

  'gross_amount',

  'discount_amount',

  'commission_amount',

  'packaging_cost',

  'tax_amount',

])

function formatValue(field, value, channels) {

  if (value == null) return '—'

  if (financialFields.has(field)) {

    return money(value)

  }

  if (field === 'channel_id') {

    return channels.find(

      (channel) =>
        String(channel.id) === String(value)

    )?.name ?? `Channel #${value}`

  }

  return String(value).replaceAll('_', ' ')

}

function formatDate(value) {

  return new Date(value).toLocaleString(

    'en-IN',

    {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    }

  )

}

export default function OrderHistory({

  orderId,

  channels = [],

}) {

  const [result, setResult] = useState(null)

  const [retry, setRetry] = useState(0)

  const requestKey = `${orderId}-${retry}`

  useEffect(() => {

    let active = true

    activityApi.getOrderHistory(orderId)

      .then((response) => {

        if (!active) return

        setResult({

          key: requestKey,

          records: response.data,

          hasMore: response.has_more,

          error: '',

        })

      })

      .catch((error) => {

        if (!active) return

        setResult({

          key: requestKey,

          records: [],

          hasMore: false,

          error:

            error.response?.data?.message ||

            'Unable to load activity history',

        })

      })

    return () => {

      active = false

    }

  }, [orderId, requestKey])

  const loading =
    result?.key !== requestKey

  if (loading) {

    return (

      <div className="flex items-center justify-center gap-3 py-12 text-slate-500">

        <LoaderCircle className="animate-spin" />

        Loading activity history...

      </div>

    )

  }

  if (result.error) {

    return (

      <div className="space-y-3 rounded-xl bg-red-50 p-4 text-red-700">

        <div className="flex items-center gap-2">

          <AlertCircle size={20} />

          {result.error}

        </div>

        <button
          type="button"
          onClick={() => setRetry((v) => v + 1)}
          className="rounded-lg border border-red-200 px-3 py-2 text-sm"
        >
          Try Again
        </button>

      </div>

    )

  }

  const records = result.records ?? []

  return (

    <section className="space-y-5">

      <div>

        <h3 className="flex items-center gap-2 text-lg font-semibold">

          <History
            size={21}
            className="text-teal-600"
          />

          Activity History

        </h3>

        <p className="mt-1 text-sm text-slate-500">

          Order #{orderId} · {records.length} recent modifications

        </p>

      </div>

      {records.length === 0 && (

        <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center">

          <History
            size={32}
            className="mx-auto text-slate-300"
          />

          <p className="mt-3 text-sm font-medium">

            No activity recorded

          </p>

          <p className="mt-1 text-xs text-slate-500">

            Future recorded modifications will appear here.

          </p>

        </div>

      )}

      <div className="space-y-4">

        {records.map((record) => {

          const config = actions[record.action] ?? {

            title: record.action,

            icon: History,

            color: 'bg-slate-100 text-slate-600',

          }

          const Icon = config.icon

          const previous =
            record.old_values ?? {}

          const updated =
            record.new_values ?? {}

          const changedFields = [

            ...new Set([

              ...Object.keys(previous),

              ...Object.keys(updated),

            ]),

          ].filter((field) =>

            field !== 'id' &&

            previous[field] !== updated[field]

          )

          return (

            <article
              key={record.id}
              className="rounded-xl border border-slate-200 bg-white p-4"
            >

              <div className="flex items-start gap-3">

                <div className={`rounded-lg p-2.5 ${config.color}`}>

                  <Icon size={20} />

                </div>

                <div className="min-w-0 flex-1">

                  <h4 className="font-semibold">

                    {config.title}

                  </h4>

                  <p className="mt-1 text-xs text-slate-500">

                    {formatDate(record.created_at)} IST

                  </p>

                  <p className="mt-1 text-xs text-slate-500">

                    User #{record.user_id}

                  </p>

                </div>

              </div>

              <div className="mt-4 rounded-lg bg-slate-50 p-3">

                <p className="text-xs text-slate-500">

                  Reason for Modification

                </p>

                <p className="mt-1 break-words text-sm">

                  {record.reason}

                </p>

              </div>

              <div className="mt-4 space-y-3">

                {changedFields.map((field) => (

                  <div
                    key={field}
                    className="rounded-lg border border-slate-100 p-3"
                  >

                    <p className="mb-2 text-xs font-medium text-slate-500">

                      {fieldLabels[field] ?? field}

                    </p>

                    <div className="flex items-center gap-2">

                      <div className="min-w-0 flex-1 rounded-lg bg-slate-100 p-2">

                        <p className="text-xs text-slate-500">

                          Before

                        </p>

                        <p className="break-words text-sm font-medium">

                          {formatValue(
                            field,
                            previous[field],
                            channels
                          )}

                        </p>

                      </div>

                      <ArrowRight
                        size={17}
                        className="shrink-0 text-slate-400"
                      />

                      <div className="min-w-0 flex-1 rounded-lg bg-teal-50 p-2">

                        <p className="text-xs text-teal-600">

                          After

                        </p>

                        <p className="break-words text-sm font-semibold text-teal-700">

                          {formatValue(
                            field,
                            updated[field],
                            channels
                          )}

                        </p>

                      </div>

                    </div>

                  </div>

                ))}

              </div>

            </article>

          )

        })}

      </div>

      {result.hasMore && (

        <p className="text-xs text-slate-500">

          Showing the latest 100 activity records.

        </p>

      )}

    </section>

  )

}