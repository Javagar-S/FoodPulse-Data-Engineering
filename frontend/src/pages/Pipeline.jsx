import { useCallback, useEffect, useState } from 'react'
import { useAdminRequest } from '../hooks/useAdminRequest'

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
} from 'recharts'

import { adminApi } from '../api/admin'
import { number, percent } from '../utils/format'
import { exportCsv } from '../utils/exportCsv'

import Drawer from '../components/common/Drawer'

import { PageHeader, StatGrid, LoadState, DataTable } from '../components/common/AdminUI'
import { dateTime, panel, control } from '../utils/adminUI'

export default function Pipeline() {

  const [refresh, setRefresh] = useState(0)

  const [autoRefresh, setAutoRefresh] = useState(false)
  const [status, setStatus] = useState('')
  const [detail, setDetail] = useState(null)

  const load = useCallback(async () => {
    const [runs, freshness] = await Promise.all([
      adminApi.getPipeline(), adminApi.getFreshness(),
    ])
    return { runs, freshness }
  }, [])
  const { data, loading, error } = useAdminRequest(refresh, load)
  const runs = data?.runs || []
  const freshness = data?.freshness || {}

  useEffect(() => {

    if (!autoRefresh) return

    const timer = setInterval(
      () => setRefresh(v => v + 1),
      30000
    )

    return () => clearInterval(timer)

  }, [autoRefresh])

  const latest = runs[0]

  const successful = runs.filter(
    run => run.status === 'SUCCESS'
  )

  const visible = runs.filter(
    run => !status || run.status === status
  )

  const chartData = [...visible]
    .reverse()
    .map(run => ({
      name: String(run.run_id).slice(0, 8),
      valid: run.valid_rows == null ? null : Number(run.valid_rows),
      rejected: run.rejected_rows == null ? null : Number(run.rejected_rows),
    }))

  const age = freshness.data_age_minutes

  return (
    <div className="space-y-6">

      <PageHeader
        title="Pipeline monitor"
        description="Monitor warehouse refreshes and ETL data quality."
        loading={loading}
        onRefresh={() => setRefresh(v => v + 1)}
      >
        <a
          href={import.meta.env.VITE_AIRFLOW_URL || 'http://127.0.0.1:8080'}
          target="_blank"
          rel="noreferrer"
          className={control}
        >
          Open Apache Airflow
        </a>
      </PageHeader>

      <LoadState loading={loading} error={error}>

        <StatGrid items={[
          {
            label: 'Latest recorded status',
            value: latest?.status,
          },
          {
            label: 'Successful published runs',
            value: successful.length,
            description: 'Within returned history',
          },
          {
            label: 'Warehouse data age',
            value: age == null
              ? 'Not published'
              : `${Math.max(0, Number(age)).toFixed(0)} min`,
          },
          {
            label: 'Latest recorded data quality',
            value: latest?.data_quality_percentage == null ? '—' : percent(latest.data_quality_percentage),
          },
        ]} />

        <section className={panel}>

          <h2 className="font-semibold">
            Warehouse freshness
          </h2>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <p className="text-sm text-slate-500">
                Source snapshot taken
              </p>
              <p className="mt-2 font-semibold">
                {dateTime(freshness.source_snapshot_at)}
              </p>
            </div>

            <div>
              <p className="text-sm text-slate-500">
                Last successful warehouse refresh
              </p>
              <p className="mt-2 font-semibold">
                {dateTime(freshness.last_refreshed_at)}
              </p>
            </div>
          </div>

          {!freshness.run_id && (
            <p className="mt-4 text-sm text-amber-700">
              No successfully published snapshot is available.
            </p>
          )}

          <label className="mt-5 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={e => setAutoRefresh(e.target.checked)}
              className="accent-teal-600"
            />
            Refresh audit information every 30 seconds
          </label>

        </section>

        <section className={panel}>

          <h2 className="font-semibold">
            Recorded ETL row validation
          </h2>

          <p className="mt-1 text-xs text-slate-500">
            Each bar represents one recorded snapshot run.
          </p>

          <div className="mt-5 h-72">

            {chartData.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Legend />

                  <Bar
                    dataKey="valid"
                    name="Valid rows"
                    stackId="rows"
                    fill="#0d9488"
                  />

                  <Bar
                    dataKey="rejected"
                    name="Rejected rows"
                    stackId="rows"
                    fill="#dc2626"
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="py-20 text-center text-slate-500">
                No recorded runs.
              </p>
            )}

          </div>

        </section>

        <section className={panel}>

          <div className="mb-5 flex flex-wrap items-center gap-3">

            <h2 className="mr-auto font-semibold">
              Pipeline execution history
            </h2>

            <select
              value={status}
              onChange={e => setStatus(e.target.value)}
              className={control}
            >
              <option value="">All statuses</option>

              {[...new Set(runs.map(r => r.status))]
                .map(value => (
                  <option key={value}>{value}</option>
                ))}
            </select>

            <button
              className={control}
              onClick={() => exportCsv(
                'foodpulse_pipeline_history.csv',
                [
                  'run_id',
                  'status',
                  'source_rows',
                  'valid_rows',
                  'rejected_rows',
                  'data_quality_percentage',
                  'extracted_at',
                  'loaded_at',
                ],
                visible
              )}
            >
              Export CSV
            </button>

          </div>

          <DataTable
            rows={visible}
            columns={[
              {
                key: 'run_id',
                label: 'Run ID',
                render: row => (
                  <button
                    className="font-medium text-brand-700"
                    onClick={() => setDetail(row)}
                  >
                    {String(row.run_id).slice(0, 12)}
                  </button>
                ),
              },
              { key: 'status', label: 'Status' },
              {
                key: 'source_rows',
                label: 'Source rows',
                render: row => row.source_rows == null ? '—' : number(row.source_rows),
              },
              {
                key: 'valid_rows',
                label: 'Valid rows',
                render: row => row.valid_rows == null ? '—' : number(row.valid_rows),
              },
              {
                key: 'rejected_rows',
                label: 'Rejected rows',
                render: row => row.rejected_rows == null ? '—' : number(row.rejected_rows),
              },
              {
                key: 'quality',
                label: 'Quality',
                render: row =>
                  row.data_quality_percentage == null ? '—' : percent(row.data_quality_percentage),
              },
              {
                key: 'extracted_at',
                label: 'Extracted at',
                render: row => dateTime(row.extracted_at),
              },
            ]}
          />

        </section>

        <p className="text-xs text-slate-500">
          This page reads warehouse audit records, not live
          Airflow task states. Inspect Airflow for running tasks,
          retries and failures that were not recorded in the warehouse.
        </p>

      </LoadState>

      <Drawer
        title="Pipeline run details"
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
      >
        {detail && (
          <div className="space-y-4">

            {Object.entries(detail).map(([key, value]) => (
              <div key={key}
                className="border-b pb-3 text-sm"
              >
                <p className="text-slate-500">
                  {key.replaceAll('_', ' ')}
                </p>

                <p className="mt-1 break-all font-medium">
                  {value == null
                    ? '—'
                    : key.endsWith('_at')
                      ? dateTime(value)
                      : String(value)}
                </p>
              </div>
            ))}

          </div>
        )}
      </Drawer>

    </div>
  )
}
