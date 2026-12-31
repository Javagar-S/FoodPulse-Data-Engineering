import { Children, useEffect, useState } from 'react'

// Display limits never change the source data used for analytics.
export default function ExpandableList({ preferenceKey, children, defaultSize = 5, empty = 'No matching records.' }) {
  const rows = Children.toArray(children)
  const storageKey = `foodpulse.list.${preferenceKey}`
  const [prefs, setPrefs] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey))
      return { open: saved?.open !== false, size: [5, 10, 20, 'all'].includes(saved?.size) ? saved.size : defaultSize }
    } catch { return { open: true, size: defaultSize } }
  })
  useEffect(() => { try { localStorage.setItem(storageKey, JSON.stringify(prefs)) } catch { /* storage unavailable */ } }, [storageKey, prefs])
  const count = prefs.size === 'all' ? rows.length : Math.min(prefs.size, rows.length)
  return <div className="mt-4 min-w-0">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
      <span>{prefs.open ? `${count} of ${rows.length} items` : `${rows.length} items hidden`}</span>
      <div className="flex items-center gap-2">
        {prefs.open && <label className="flex items-center gap-1">Show <select aria-label="Items to display" value={prefs.size} onChange={e => setPrefs(p => ({...p, size: e.target.value === 'all' ? 'all' : Number(e.target.value)}))} className="rounded-md border bg-white px-2 py-1 text-slate-700">{[5,10,20,'all'].map(n => <option key={n} value={n}>{n === 'all' ? 'All' : n}</option>)}</select></label>}
        <button type="button" aria-expanded={prefs.open} onClick={() => setPrefs(p => ({...p, open: !p.open}))} className="rounded-md border bg-white px-2 py-1 text-slate-700 hover:bg-slate-50">{prefs.open ? 'Collapse' : 'Expand'}</button>
      </div>
    </div>
    {prefs.open && <div className="max-h-[360px] space-y-2 overflow-y-auto overscroll-contain pr-1">{count ? rows.slice(0,count) : <p className="py-6 text-center text-sm text-slate-500">{empty}</p>}</div>}
    {prefs.open && count < rows.length && <button type="button" onClick={() => setPrefs(p => ({...p, size: 'all'}))} className="mt-3 w-full rounded-lg border border-teal-200 py-2 text-sm font-medium text-teal-700 hover:bg-teal-50">View all {rows.length} items</button>}
  </div>
}
