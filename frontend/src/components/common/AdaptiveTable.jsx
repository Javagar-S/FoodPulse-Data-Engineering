import { Children, cloneElement, isValidElement, useEffect, useState } from 'react'

const sizes = [5, 10, 20, 50, 100]
const button = 'rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-40'
export function useTablePreferences(key, defaultSize = 10) {
  const [prefs, setPrefs] = useState(() => {
    let stored = {}
    try { stored = JSON.parse(localStorage.getItem(`foodpulse.table.${key}`)) || {} } catch { /* storage unavailable */ }
    return { size: sizes.includes(stored.size) ? stored.size : defaultSize, open: stored.open !== false, compact: stored.compact !== false, hidden: Array.isArray(stored.hidden) ? stored.hidden : [] }
  })
  useEffect(() => { try { localStorage.setItem(`foodpulse.table.${key}`, JSON.stringify(prefs)) } catch { /* storage unavailable */ } }, [key, prefs])
  const update = patch => setPrefs(old => ({ ...old, ...patch }))
  return { ...prefs, update }
}

export function TableControls({ prefs, headings, required = [], onSizeChange }) {
  return <div className="flex flex-wrap items-center gap-2 text-sm">
    <button type="button" className={button} aria-expanded={prefs.open} onClick={() => prefs.update({ open: !prefs.open })}>{prefs.open ? 'Collapse table' : 'Show table'}</button>
    {prefs.open && <>
      <label className="flex items-center gap-2 text-slate-600">Rows <select className={button} value={prefs.size} onChange={e => { const size = Number(e.target.value); prefs.update({ size }); onSizeChange?.(size) }}>{sizes.map(n => <option key={n} value={n}>{n}</option>)}</select></label>
      <button type="button" className={button} aria-pressed={prefs.compact} onClick={() => prefs.update({ compact: !prefs.compact })}>{prefs.compact ? 'Compact' : 'Comfortable'}</button>
      <details className="relative"><summary className={`${button} cursor-pointer`}>Columns</summary><div className="absolute right-0 z-30 mt-1 w-56 max-w-[80vw] rounded-lg border bg-white p-3 shadow-lg">
        {headings.map(h => <label key={h} className="flex items-center gap-2 py-1"><input type="checkbox" checked={!prefs.hidden.includes(h) || required.includes(h) || h === headings[0]} disabled={required.includes(h) || h === headings[0]} onChange={e => prefs.update({ hidden: e.target.checked ? prefs.hidden.filter(x => x !== h) : [...prefs.hidden, h] })}/>{h}</label>)}
        <button type="button" className="mt-2 text-teal-700" onClick={() => prefs.update({ hidden: [] })}>Reset columns</button>
      </div></details>
    </>}
  </div>
}

export function TablePager({ page, total, size, onPage, disabled = false }) {
  const pages = Math.max(1, Math.ceil(total / size))
  return <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 p-3 text-sm text-slate-600">
    <span>{total ? `${(page - 1) * size + 1}–${Math.min(page * size, total)} of ${total.toLocaleString('en-IN')}` : '0 records'}</span>
    <div className="flex flex-wrap items-center gap-2"><button type="button" className={button} disabled={disabled || page <= 1} onClick={() => onPage(page - 1)}>Previous</button><label>Page <input key={page} aria-label="Jump to page" type="number" min={1} max={pages} defaultValue={page} disabled={disabled || !total} className="w-20 rounded border px-2 py-1" onKeyDown={e => { if (e.key === 'Enter') { const n = Number(e.currentTarget.value); if (Number.isInteger(n) && n >= 1 && n <= pages) onPage(n); else e.currentTarget.value = page } }} onBlur={e => { e.currentTarget.value = page }}/></label><span>of {total ? pages : 0}</span><button type="button" className={button} disabled={disabled || page >= pages} onClick={() => onPage(page + 1)}>Next</button></div>
  </div>
}

export function TableBody({ headings, children, prefs, required = [] }) {
  const visible = headings.map((h,i) => i === 0 || !prefs.hidden.includes(h) || required.includes(h) ? i : -1).filter(i => i >= 0)
  const rows = Children.toArray(children).filter(isValidElement)
  return <div className={`overflow-x-auto overscroll-auto rounded-b-lg ${prefs.size > 10 ? 'max-h-[420px] overflow-y-auto' : ''} ${prefs.compact ? '[&_td]:!py-2' : '[&_td]:!py-4'}`}>
    <table className="w-full whitespace-nowrap text-left text-sm"><thead className="sticky top-0 z-10 bg-slate-50 text-slate-600"><tr>{visible.map(i => <th key={headings[i]} scope="col" className="px-3 py-3 font-medium">{headings[i]}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">
      {rows.map(row => cloneElement(row, {}, Children.toArray(row.props.children).filter((_,i) => visible.includes(i))))}
      {!rows.length && <tr><td colSpan={Math.max(1,visible.length)} className="p-6 text-center text-slate-500">No matching records.</td></tr>}
    </tbody></table>
  </div>
}

// For small lists already fetched in full. Do not use for a server-paginated result.
export default function AdaptiveTable({ preferenceKey, headings, children, defaultSize = 10, required = [headings[0]], resetKey }) {
  const prefs = useTablePreferences(preferenceKey, defaultSize)
  const [page, setPage] = useState(1)
  const rows = Children.toArray(children).filter(isValidElement)
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / prefs.size)))
  useEffect(() => { setPage(1) }, [resetKey])
  useEffect(() => { if (page !== current) setPage(current) }, [page, current])
  return <div className="my-3 min-w-0 rounded-lg border border-slate-200"><div className="flex flex-wrap items-center justify-between gap-2 p-3"><span className="text-sm text-slate-500">{rows.length.toLocaleString('en-IN')} records</span><TableControls prefs={prefs} headings={headings} required={required} onSizeChange={() => setPage(1)}/></div>{prefs.open && <><TableBody headings={headings} prefs={prefs} required={required}>{rows.slice((current-1)*prefs.size,current*prefs.size)}</TableBody><TablePager page={current} total={rows.length} size={prefs.size} onPage={setPage}/></>}</div>
}
