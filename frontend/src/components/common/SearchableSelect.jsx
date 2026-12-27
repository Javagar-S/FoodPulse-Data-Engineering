import { useState } from 'react'
import { Search, Check } from 'lucide-react'

export default function SearchableSelect({
  label,
  options = [],
  value,
  onChange,
  placeholder = 'Search and select...',
}) {
  const [search, setSearch] = useState('')

  const filtered = options.filter((option) =>
    String(option.label ?? '')
      .toLowerCase()
      .includes(search.toLowerCase())
  )

  return (
    <div className="space-y-2">

      <p className="text-sm font-medium">
        {label}
      </p>

      <div className="relative">

        <Search
          size={17}
          className="absolute left-3 top-3 text-slate-400"
        />

        <input
          aria-label={`Search ${label}`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-lg border border-slate-200 py-2.5 pl-10 pr-3 text-sm"
        />

      </div>

      <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200">

        {filtered.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={
              String(value) === String(option.value)
            }
            onClick={() => onChange(option.value)}
            className={`flex w-full items-center justify-between px-3 py-3 text-left text-sm hover:bg-slate-50 ${
              String(value) === String(option.value)
                ? 'bg-brand-50 font-medium text-brand-700'
                : ''
            }`}
          >
            {option.label}

            {String(value) === String(option.value) && (
              <Check size={16} />
            )}
          </button>
        ))}

        {!filtered.length && (
          <p className="p-4 text-sm text-slate-400">
            No matching items
          </p>
        )}

      </div>

    </div>
  )
}