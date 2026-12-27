
import { useState } from 'react'

import {
  CheckCircle2,
  Download,
  AlertTriangle,
} from 'lucide-react'

import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
} from 'recharts'

import { exportCsv } from '../../utils/exportCsv'

const labels = {
  whitespace_removed: 'Whitespace removed',
  currency_normalized: 'Numeric formats standardized',
  dates_standardized: 'Dates standardized',
  sku_standardized: 'SKU capitalization corrected',
  order_type_standardized: 'Order types standardized',
  quantity_normalized: 'Quantities standardized',
  optional_values_defaulted: 'Optional values defaulted',
}

export default function DataQualityReport({
  report,
}) {
  const [search, setSearch] = useState('')
  const [field, setField] = useState('')

  const processed = Number(
    report.processed_rows || 0
  )

  const rejected = Number(
    report.rejected_rows || 0
  )

  const duplicate = Number(
    report.duplicate_rows || 0
  )

  const candidates = Number(
    report.candidate_rows || 0
  )

  const rate = processed > 0
    ? (processed - rejected) * 100 / processed
    : null

  const chartData = [
    {
      name: 'Candidate rows',
      value: candidates,
      color: '#0d9488',
    },
    {
      name: 'Duplicate rows',
      value: duplicate,
      color: '#d97706',
    },
    {
      name: 'Rejected rows',
      value: rejected,
      color: '#dc2626',
    },
  ]

  const issues = report.issues || []

  const filtered = issues.filter(issue =>
    (!field || issue.field === field) &&
    `${issue.order_id} ${issue.message} ${issue.row}`
      .toLowerCase()
      .includes(search.toLowerCase())
  )

  const fields = [
    ...new Set(issues.map(issue => issue.field)),
  ]

  const downloadIssues = () => {
    exportCsv(
      'foodpulse_validation_issues.csv',
      [
        'row',
        'order_id',
        'field',
        'message',
      ],
      filtered
    )
  }

  const downloadCleaned = () => {
    if (rejected || typeof report.cleaned_csv !== 'string') return
    const url = URL.createObjectURL(new Blob([report.cleaned_csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'foodpulse_cleaned_sales.csv'
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <section className="space-y-5 rounded-xl border bg-white p-5">

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Dataset quality report</h2>
        <button type="button" onClick={downloadCleaned} disabled={rejected > 0 || typeof report.cleaned_csv !== 'string'} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm disabled:opacity-40">
          <Download size={16} /> Download normalized CSV
        </button>
      </div>
      <p className="text-xs text-slate-500">Duplicate rows are not new sales. Missing optional expenses default to zero.</p>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">

        {[
          ['Source rows', report.source_rows],
          ['Empty rows removed', report.blank_rows_removed],
          ['Rows normalized', report.cleaned_rows],
          ['Candidate orders', report.candidate_orders],
          ['Duplicate orders', report.duplicate_orders],
          ['Rejected rows', rejected],
          ['Invalid orders with ID',
            report.invalid_orders_with_id],
          [
            'Rows passing quality checks',
            rate == null ? '—' : rate.toFixed(1) + '%',
          ],
        ].map(([label, value]) => (
          <article
            key={label}
            className="rounded-xl border p-4"
          >
            <p className="text-xs text-slate-500">
              {label}
            </p>

            <p className="mt-2 text-2xl font-bold">
              {value ?? '—'}
            </p>
          </article>
        ))}

      </div>

      <div className="grid gap-5 lg:grid-cols-2">

        <div className="rounded-xl border p-4">

          <h3 className="font-semibold">
            Row validation outcomes
          </h3>

          <div className="h-56">

            {processed > 0 ? (
              <ResponsiveContainer
                width="100%"
                height="100%"
              >
                <PieChart>
                  <Pie
                    data={chartData.filter(
                      row => row.value > 0
                    )}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="55%"
                    outerRadius="80%"
                  >
                    {chartData
                      .filter(row => row.value > 0)
                      .map(row => (
                        <Cell
                          key={row.name}
                          fill={row.color}
                        />
                      ))}
                  </Pie>

                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <p className="py-16 text-center text-sm">
                No nonempty rows.
              </p>
            )}

          </div>

          {chartData.map(row => (
            <div
              key={row.name}
              className="flex items-center gap-2 py-1 text-sm"
            >
              <span
                className="h-3 w-3 rounded-full"
                style={{ background: row.color }}
              />

              {row.name}

              <strong className="ml-auto">
                {row.value}
              </strong>
            </div>
          ))}

        </div>

        <div className="rounded-xl border p-4">

          <h3 className="font-semibold">
            Automatic cleaning actions
          </h3>

          <div className="mt-4 space-y-3">

            {Object.entries(
              report.changes || {}
            ).map(([key, value]) => (
              <div
                key={key}
                className="flex items-center gap-2 text-sm"
              >
                <CheckCircle2
                  size={17}
                  className="text-green-600"
                />

                <span>{labels[key] || key}</span>

                <strong className="ml-auto">
                  {value}
                </strong>
              </div>
            ))}

          </div>

          <p className="mt-4 text-xs text-slate-500">
            Counts represent individual cleaning actions.
            One row may receive several corrections.
          </p>

        </div>

      </div>

      <div className="space-y-4">

        <div className="flex flex-wrap items-center gap-3">

          <h3 className="font-semibold">
            Validation issues
          </h3>

          <button
            type="button"
            onClick={downloadIssues}
            disabled={!filtered.length}
            className="ml-auto flex items-center gap-2 rounded-lg border px-3 py-2 text-sm disabled:opacity-40"
          >
            <Download size={16} />
            Export issues
          </button>

        </div>

        <div className="flex flex-wrap gap-3">

          <input
            placeholder="Search order or problem..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="rounded-lg border p-3 text-sm"
          />

          <select
            value={field}
            onChange={e => setField(e.target.value)}
            className="rounded-lg border p-3 text-sm"
          >
            <option value="">All fields</option>

            {fields.map(value => (
              <option key={value}>{value}</option>
            ))}
          </select>

        </div>

        <div className="max-h-96 overflow-auto">

          <table className="w-full text-left text-sm">

            <thead className="sticky top-0 bg-slate-50">
              <tr>
                {[
                  'Row',
                  'Order',
                  'Field',
                  'Problem',
                ].map(label => (
                  <th key={label} className="p-3">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>

              {filtered.map((issue, index) => (
                <tr key={index} className="border-b">
                  <td className="p-3">{issue.row}</td>
                  <td className="p-3">{issue.order_id}</td>
                  <td className="p-3">{issue.field}</td>

                  <td className="p-3 text-red-600">
                    {issue.message}
                  </td>
                </tr>
              ))}

            </tbody>
          </table>

          {!filtered.length && (
            <p className="p-5 text-sm text-slate-500">
              No matching validation issues.
            </p>
          )}

        </div>

        {report.total_issues > issues.length && (
          <p className="text-xs text-amber-700">
            Showing the first {issues.length} of
            {' '}{report.total_issues} detected issues.
          </p>
        )}

      </div>

      {rejected > 0 ? (
        <div className="flex gap-3 rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
          <AlertTriangle className="shrink-0" />

          Correct the flagged records and upload the
          report again before confirming the import.
        </div>
      ) : (
        <div className="flex gap-3 rounded-lg bg-green-50 p-4 text-sm text-green-800">
          <CheckCircle2 className="shrink-0" />

          Preflight checks passed.
          Final validation occurs during import.
        </div>
      )}

    </section>
  )
}

