import AdaptiveTable from '../components/common/AdaptiveTable'
import RevertImport from '../components/imports/RevertImport'

import { useEffect, useRef, useState } from 'react'

import {
  RefreshCw,
  Eye,
  Download,
  LoaderCircle,
} from 'lucide-react'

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

import { importsApi } from '../api/imports'
import { salesApi } from '../api/sales'

import { exportCsv } from '../utils/exportCsv'
import { normalizeChannels, normalizeHistory, normalizeBatch, countTotal } from '../utils/importMapping'

import ImportWizard
  from '../components/imports/SmartImportWizard'

import Drawer from '../components/common/Drawer'

export default function Imports() {

  const [tab, setTab] = useState('upload')

  const [channelResult, setChannelResult] = useState(null)
  const [historyResult, setHistoryResult] = useState(null)
  const [refresh, setRefresh] = useState(0)
  const [source, setSource] = useState('')
  const [status, setStatus] = useState('')
  const [query, setQuery] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const detailRequest = useRef(0)

  const channels = channelResult?.rows ?? []
  const loading = channelResult === null
  const error = channelResult?.error ?? ''
  const historyLoading = historyResult?.refresh !== refresh
  const history = historyLoading ? [] : historyResult.rows
  const historyError = historyLoading ? '' : historyResult.error

  useEffect(() => {
    let active = true
    salesApi.getChannels()
      .then(data => {
        const rows = normalizeChannels(data)
        if (active) setChannelResult({ rows, error: '' })
      })
      .catch(err => {
        if (active) setChannelResult({ rows: [], error: err.response?.data?.error || err.message || 'Unable to retrieve sales channels.' })
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    importsApi.getHistory()
      .then(data => {
        const rows = normalizeHistory(data)
        if (active) setHistoryResult({ refresh, rows, error: '' })
      })
      .catch(err => {
        if (active) setHistoryResult({ refresh, rows: [], error: err.response?.data?.error || err.message || 'Unable to retrieve import history.' })
      })
    return () => { active = false }
  }, [refresh])

  const dateKey = value => {
    const date = new Date(value)
    if (!value || !Number.isFinite(date.getTime())) return ''
    const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date)
    return ['year','month','day'].map(k => parts.find(p => p.type === k).value).join('-')
  }
  const chartRows = history.filter(row => {
    const date = dateKey(row.created_at)
    return (!status || row.status === status) &&
      String(row.filename ?? '').toLowerCase().includes(query.trim().toLowerCase()) &&
      (!from || (date && date >= from)) && (!to || (date && date <= to))
  })
  const filtered = chartRows.filter(row => !source || (row.source || 'Unknown') === source)
    .sort((a,b) => (Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0))
  const sum = key => countTotal(filtered, key)

  const chartData = [...new Set(
    chartRows.map(row => row.source || 'Unknown')
  )].map(name => {

    const rows = chartRows.filter(
      row => (row.source || 'Unknown') === name
    )

    const total = key => countTotal(rows, key)

    return {
      name,
      imported: total('imported_orders'),
      rejected: total('rejected_orders'),
      duplicates: total('duplicate_orders'),
    }
  })

  const inspect = async id => {
    const request = ++detailRequest.current
    setDetail({ id })
    setDetailLoading(true)
    setDetailError('')

    try {
      const data = await importsApi.getBatch(id)
      if (request === detailRequest.current) setDetail(normalizeBatch(data))

    } catch {
      if (request === detailRequest.current) setDetailError('Unable to load batch details.')

    } finally {
      if (request === detailRequest.current) setDetailLoading(false)
    }
  }

  const downloadHistory = () => {
    exportCsv(
      'foodpulse_import_history.csv',
      [
        'id',
        'filename',
        'source',
        'status',
        'total_rows',
        'imported_orders',
        'duplicate_orders',
        'rejected_orders',
        'created_at',
      ],
      filtered
    )
  }

  const dateLabel = value =>
    value
      ? new Date(value).toLocaleString('en-IN', {
          timeZone: 'Asia/Kolkata',
        })
      : '—'

  const card =
    'rounded-xl border bg-white p-5 shadow-sm'

  return (
    <div className="space-y-6">

      <header className="flex flex-wrap justify-between gap-4">

        <div>
          <p className="text-xs font-semibold tracking-widest text-brand-700">
            DATA INGESTION
          </p>

          <h1 className="mt-2 text-3xl font-bold">
            Smart data import
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Import sales reports and monitor data quality.
          </p>
        </div>

        <button
          onClick={() => setRefresh(v => v + 1)}
          disabled={historyLoading}
          className="flex items-center gap-2 rounded-lg border bg-white px-4 py-3 text-sm"
        >
          <RefreshCw size={17} />
          Refresh history
        </button>

      </header>

      <div className="flex flex-wrap gap-3">

        {[
          ['upload', 'New import'],
          ['history', 'Import history'],
        ].map(([value, label]) => (
          <button
            key={value}
            onClick={() => setTab(value)}
            className={`rounded-lg px-4 py-3 text-sm font-medium ${
              tab === value
                ? 'bg-brand-600 text-white'
                : 'border bg-white'
            }`}
          >
            {label}
          </button>
        ))}

      </div>

      {/* Keep the wizard mounted when switching tabs. */}

      <div hidden={tab !== 'upload'}>

        {loading ? (
          <p className="flex gap-2 py-8">
            <LoaderCircle className="animate-spin" />
            Loading sales channels...
          </p>
        ) : error ? (
          <p className="rounded-lg bg-red-50 p-4 text-red-600">
            {error}
          </p>
        ) : (
          <ImportWizard
            channels={channels.filter(
              channel => channel.is_active !== false
            )}
            onImported={() =>
              setRefresh(v => v + 1)
            }
          />
        )}

      </div>

      {tab === 'history' && (

        historyLoading ? (
          <p className="py-8">
            Loading import history...
          </p>
        ) : historyError ? (
          <p className="rounded-lg bg-red-50 p-4 text-red-600">
            {historyError}
          </p>
        ) : (
          <>

            <section className="flex flex-wrap gap-3 rounded-xl border bg-white p-4">

              <select
                value={source}
                onChange={event =>
                  setSource(event.target.value)
                }
                className="rounded-lg border p-3 text-sm"
              >
                <option value="">All sources</option>

                {[...new Set(
                  history.map(row => row.source || 'Unknown')
                )].filter(Boolean).map(value => (
                  <option key={value}>{value}</option>
                ))}
              </select>

              <select
                value={status}
                onChange={event =>
                  setStatus(event.target.value)
                }
                className="rounded-lg border p-3 text-sm"
              >
                <option value="">All statuses</option>

                {[...new Set(
                  history.map(row => row.status)
                )].filter(Boolean).map(value => (
                  <option key={value}>{value}</option>
                ))}
              </select>

              <input aria-label="Search filename" placeholder="Search filename..." value={query} onChange={e=>setQuery(e.target.value)} className="min-w-0 flex-1 rounded-lg border p-3 text-sm" />
              <label className="text-xs text-slate-500">From<input type="date" value={from} max={to||undefined} onChange={e=>setFrom(e.target.value)} className="block rounded-lg border p-2 text-sm" /></label>
              <label className="text-xs text-slate-500">To<input type="date" value={to} min={from||undefined} onChange={e=>setTo(e.target.value)} className="block rounded-lg border p-2 text-sm" /></label>
              <button type="button" className="rounded-lg border px-3 text-sm" onClick={()=>{setSource('');setStatus('');setQuery('');setFrom('');setTo('')}}>Clear filters</button>
              <button
                onClick={downloadHistory}
                className="ml-auto flex items-center gap-2 rounded-lg border px-4 text-sm"
              >
                <Download size={17} />
                Export history
              </button>

            </section>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">

              {[
                ['Import batches', filtered.length],
                ['Imported orders', sum('imported_orders')],
                ['Duplicate orders', sum('duplicate_orders')],
                ['Rejected orders', sum('rejected_orders')],
              ].map(([label, value]) => (
                <article key={label} className={card}>

                  <p className="text-sm text-slate-500">
                    {label}
                  </p>

                  <p className="mt-3 text-2xl font-bold">
                    {value == null ? '—' : value.toLocaleString('en-IN')}
                  </p>

                </article>
              ))}

            </div>

            <section className={card}>

              <h2 className="font-semibold">
                Import outcomes by sales source
              </h2>

              <p className="text-xs text-slate-500">
                Based on the available import history.
                Click a bar to filter the records. The chart retains all sources for comparison.
              </p>

              <div className="mt-5 h-72">

                {chartData.length ? (
                  <ResponsiveContainer
                    width="100%"
                    height="100%"
                  >

                    <BarChart data={chartData}>

                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                      />

                      <XAxis dataKey="name" />
                      <YAxis allowDecimals={false} />
                      <Tooltip />
                      <Legend />

                      {[
                        ['imported', 'Imported', '#0d9488'],
                        ['duplicates', 'Duplicates', '#d97706'],
                        ['rejected', 'Rejected', '#dc2626'],
                      ].map(([key, label, color]) => (
                        <Bar
                          key={key}
                          dataKey={key}
                          name={label}
                          fill={color}
                          stackId="outcomes"
                          isAnimationActive={false}
                          cursor="pointer"
                          onClick={entry => {
                            const name =
                              entry?.payload?.name ??
                              entry?.name

                            if (name) {
                              setSource(old =>
                                old === name ? '' : name
                              )
                            }
                          }}
                        />
                      ))}

                    </BarChart>

                  </ResponsiveContainer>
                ) : (
                  <p className="py-20 text-center text-sm text-slate-500">
                    No matching import batches.
                  </p>
                )}

              </div>

            </section>

            <section className={card}>

              <h2 className="font-semibold">
                Previous imports
              </h2>

              <AdaptiveTable preferenceKey="imports.history" defaultSize={10} headings={['File','Source','Date','Imported','Duplicates','Rejected','Status','Action']} required={['File','Source','Status','Action']} resetKey={JSON.stringify([source,status,query,from,to])}>
                    {filtered.map(batch => (
                      <tr
                        key={batch.id}
                        className="border-b hover:bg-slate-50"
                      >

                        <td className="p-3 font-medium whitespace-normal break-all max-w-[280px]">
                          {batch.filename}
                        </td>

                        <td className="p-3">
                          {batch.source}
                        </td>

                        <td className="p-3">
                          {dateLabel(batch.created_at)}
                        </td>

                        <td className="p-3 text-green-700">
                          {batch.imported_orders ?? '—'}
                        </td>

                        <td className="p-3 text-amber-700">
                          {batch.duplicate_orders ?? '—'}
                        </td>

                        <td className="p-3 text-red-600">
                          {batch.rejected_orders ?? '—'}
                        </td>

                        <td className="p-3">
                          {batch.status}
                        </td>

                        <td className="p-3">

                          <button
                            onClick={() => inspect(batch.id)}
                            className="flex items-center gap-2 text-brand-700"
                          >
                            <Eye size={17} />
                            Details
                          </button>
                          <RevertImport batch={batch} refresh={() => setRefresh(n => n+1)} />

                        </td>

                      </tr>
                    ))}

              </AdaptiveTable>
            </section>

          </>
        )

      )}

      <Drawer
        title="Import batch details"
        open={Boolean(detail)}
        busy={detailLoading}
        onClose={() => { detailRequest.current += 1; setDetail(null); setDetailLoading(false) }}
      >

        {detailLoading ? (
          <p>Loading batch details...</p>
        ) : detailError ? (
          <p className="text-red-600">
            {detailError}
          </p>
        ) : detail && (
          <div className="space-y-4">

            {[
              ['Batch ID', detail.id],
              ['Filename', detail.filename],
              ['Source', detail.source],
              ['Status', detail.status],
              ['Source rows', detail.total_rows],
              ['Imported orders', detail.imported_orders],
              ['Duplicate orders', detail.duplicate_orders],
              ['Rejected orders', detail.rejected_orders],
              ['Imported at', dateLabel(detail.created_at)],
            ].map(([label, value]) => (
              <div
                key={label}
                className="flex justify-between gap-3 border-b pb-3 text-sm"
              >
                <span className="text-slate-500">
                  {label}
                </span>

                <strong>{value ?? '—'}</strong>
              </div>
            ))}

            <h3 className="font-semibold">
              Validation and rejection details
            </h3>

            <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs">
              {JSON.stringify(
                detail.errors ?? 'No rejection details reported by the API.', 
                null,
                2
              )}
            </pre>

          </div>
        )}

      </Drawer>

    </div>
  )
}

