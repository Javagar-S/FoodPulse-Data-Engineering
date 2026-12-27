import { useCallback, useState } from 'react'
import { useAdminRequest } from '../hooks/useAdminRequest'

import { adminApi } from '../api/admin'
import { exportCsv } from '../utils/exportCsv'

import Drawer from '../components/common/Drawer'

import { PageHeader, StatGrid, LoadState, DataTable } from '../components/common/AdminUI'
import { dateTime, panel, control } from '../utils/adminUI'

function displayValue(value) {

  if (value == null) return '—'

  if (typeof value === 'object') {
    return JSON.stringify(value, null, 2)
  }

  return String(value)
}

const friendly = value =>
  String(value || '')
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^./, first => first.toUpperCase())

export default function Activity() {


  const [search, setSearch] = useState('')
  const [entity, setEntity] = useState('')
  const [action, setAction] = useState('')

  const [refresh, setRefresh] = useState(0)

  const [detail, setDetail] = useState(null)

  const load = useCallback(() => adminApi.getActivity(), [])
  const { data, loading, error } = useAdminRequest(refresh, load)
  const rows = data || []

  const visible = rows.filter(row =>
    (!entity || row.entity_type === entity) &&
    (!action || row.action === action) &&
    `${row.user_id} ${row.entity_id} ${row.action} ${row.reason}`
      .toLowerCase()
      .includes(search.toLowerCase())
  )

  const before = detail?.old_values || {}
  const after = detail?.new_values || {}

  const changedFields = [
    ...new Set([
      ...Object.keys(before),
      ...Object.keys(after),
    ]),
  ].filter(key =>
    JSON.stringify(before[key]) !==
    JSON.stringify(after[key])
  )

  return (
    <div className="space-y-6">

      <PageHeader
        title="Activity history"
        description="Inspect recorded modifications and maintain accountability."
        loading={loading}
        onRefresh={() => setRefresh(v => v + 1)}
      />

      <LoadState loading={loading} error={error}>

        <StatGrid items={[
          {
            label: 'Recorded activities',
            value: rows.length,
            description: 'Latest 100 available records',
          },
          {
            label: 'Order activities',
            value: rows.filter(
              r => r.entity_type === 'ORDER'
            ).length,
          },
          {
            label: 'Inventory activities',
            value: rows.filter(r =>
              ['INGREDIENT', 'STOCK_MOVEMENT']
                .includes(r.entity_type)
            ).length,
          },
          {
            label: 'Users involved',
            value: new Set(
              rows.map(r => r.user_id)
            ).size,
          },
        ]} />

        <section className={panel}>

          <div className="mb-5 flex flex-wrap gap-3">

            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search user, record or reason..."
              className={control}
            />

            <select
              value={entity}
              onChange={e => setEntity(e.target.value)}
              className={control}
            >
              <option value="">All record types</option>

              {[...new Set(rows.map(r => r.entity_type))]
                .map(value => (
                  <option key={value} value={value}>
                    {friendly(value)}
                  </option>
                ))}
            </select>

            <select
              value={action}
              onChange={e => setAction(e.target.value)}
              className={control}
            >
              <option value="">All actions</option>

              {[...new Set(rows.map(r => r.action))]
                .map(value => (
                  <option key={value} value={value}>
                    {friendly(value)}
                  </option>
                ))}
            </select>

            <button
              className={control}
              onClick={() => exportCsv(
                'foodpulse_activity_history.csv',
                [
                  'id',
                  'user_id',
                  'action',
                  'entity_type',
                  'entity_id',
                  'reason',
                  'created_at',
                  'old_values',
                  'new_values',
                ],
                visible
              )}
            >
              Export activity
            </button>

          </div>

          <DataTable
            rows={visible}
            columns={[
              {
                key: 'created_at',
                label: 'Date and time',
                render: row => dateTime(row.created_at),
              },
              {
                key: 'user_id',
                label: 'User',
                render: row => `User #${row.user_id}`,
              },
              {
                key: 'action',
                label: 'Action',
                render: row => friendly(row.action),
              },
              {
                key: 'entity_type',
                label: 'Record',
                render: row =>
                  `${friendly(row.entity_type)} #${row.entity_id}`,
              },
              { key: 'reason', label: 'Reason' },
              {
                key: 'details',
                label: 'Details',
                render: row => (
                  <button
                    onClick={() => setDetail(row)}
                    className="font-medium text-brand-700"
                  >
                    View changes
                  </button>
                ),
              },
            ]}
          />

        </section>

      </LoadState>

      <Drawer
        title="Activity details"
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
      >

        {detail && (
          <div className="space-y-5">

            <section className="rounded-xl bg-slate-50 p-4">

              <h3 className="font-semibold">
                {friendly(detail.action)}
              </h3>

              <p className="mt-2 text-sm">
                {friendly(detail.entity_type)}
                {' #'}{detail.entity_id}
              </p>

              <p className="mt-2 text-sm text-slate-500">
                {dateTime(detail.created_at)}
                {' · User #'}{detail.user_id}
              </p>

              <p className="mt-3 text-sm">
                Reason: {detail.reason}
              </p>

            </section>

            <h3 className="font-semibold">
              Changed values
            </h3>

            {changedFields.map(key => (
              <section
                key={key}
                className="rounded-xl border p-4"
              >

                <h4 className="mb-3 font-medium">
                  {friendly(key)}
                </h4>

                <div className="grid grid-cols-2 gap-3">

                  <div className="min-w-0 rounded-lg bg-red-50 p-3">
                    <p className="mb-2 text-xs text-red-700">
                      Previous value
                    </p>
                    <pre className="whitespace-pre-wrap break-all text-xs">
                      {displayValue(before[key])}
                    </pre>
                  </div>

                  <div className="min-w-0 rounded-lg bg-green-50 p-3">
                    <p className="mb-2 text-xs text-green-700">
                      New value
                    </p>
                    <pre className="whitespace-pre-wrap break-all text-xs">
                      {displayValue(after[key])}
                    </pre>
                  </div>

                </div>

              </section>
            ))}

            {!changedFields.length && (
              <p className="text-sm text-slate-500">
                No changed fields were recorded.
              </p>
            )}

          </div>
        )}

      </Drawer>

    </div>
  )
}
