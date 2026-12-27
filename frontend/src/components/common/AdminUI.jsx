import {
  RefreshCw,
  LoaderCircle,
  AlertCircle,
} from 'lucide-react'

import { panel, control } from '../../utils/adminUI'

export function PageHeader({
  title,
  description,
  onRefresh,
  loading,
  children,
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="mt-2 text-3xl font-bold">
          {title}
        </h1>

        <p className="mt-2 text-sm text-slate-500">
          {description}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">

        {children}

        {onRefresh && (
          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            className={`${control} flex items-center gap-2`}
          >
            <RefreshCw
              size={17}
              className={loading ? 'animate-spin' : ''}
            />
            Refresh
          </button>
        )}

      </div>
    </header>
  )
}

export function StatGrid({ items }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">

      {items.map(item => (
        <article key={item.label} className={panel}>

          <p className="text-sm text-slate-500">
            {item.label}
          </p>

          <p className={`mt-3 break-words text-2xl font-bold ${
            item.color || 'text-slate-900'
          }`}>
            {item.value ?? '—'}
          </p>

          {item.description && (
            <p className="mt-2 text-xs text-slate-500">
              {item.description}
            </p>
          )}

        </article>
      ))}

    </div>
  )
}

export function LoadState({ loading, error, children }) {

  if (loading) {
    return (
      <div className="flex justify-center gap-3 py-16">
        <LoaderCircle className="animate-spin text-brand-600" />
        Loading records...
      </div>
    )
  }

  if (error) {
    return (
      <div role="alert"
        className="flex gap-3 rounded-xl bg-red-50 p-4 text-sm text-red-700"
      >
        <AlertCircle className="shrink-0" />
        {String(error)}
      </div>
    )
  }

  return children
}

export function DataTable({ columns, rows }) {

  return (
    <div className="overflow-x-auto">

      <table className="w-full whitespace-nowrap text-left text-sm">

        <thead className="bg-slate-50 text-slate-600">
          <tr>
            {columns.map(column => (
              <th key={column.key} className="p-3">
                {column.label}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>

          {rows.map((row, index) => (
            <tr
              key={row.id ?? row.run_id ?? index}
              className="border-b hover:bg-slate-50"
            >
              {columns.map(column => (
                <td key={column.key} className="p-3">
                  {column.render
                    ? column.render(row)
                    : row[column.key] ?? '—'}
                </td>
              ))}
            </tr>
          ))}

        </tbody>

      </table>

      {!rows.length && (
        <p className="py-10 text-center text-sm text-slate-500">
          No matching records.
        </p>
      )}

    </div>
  )
}
