import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Package, Truck, Trash2 } from 'lucide-react'
import { stockApi } from '../../api/stock'

export default function LiveStockAlerts({ refresh = 0 }) {
  const [result, setResult] = useState(null)
  const loading = result?.refresh !== refresh

  useEffect(() => {
    let active = true
    stockApi.getCatalog().then(items => {
      if (!Array.isArray(items)) throw new Error('Invalid catalog')
      if (active) setResult({ refresh, items, error: '' })
    }).catch(err => {
      if (active) setResult({
        refresh, items: [],
        error: err.response?.data?.error || err.response?.data?.msg || 'Unable to load live stock',
      })
    })
    return () => { active = false }
  }, [refresh])

  const alerts = loading ? [] : result.items.filter(
    item => item.is_active && item.stock_status !== 'IN_STOCK'
  )
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <AlertTriangle size={19} className="text-amber-600" /> Live stock alerts
        </h2>
        <Link to="/inventory?action=alerts" className="text-sm font-medium text-brand-700">View inventory</Link>
      </div>
      {loading ? <p className="mt-3 text-sm text-slate-500">Loading live stock...</p>
        : result.error ? <p role="alert" className="mt-3 text-sm text-red-600">{result.error}</p>
        : alerts.length ? (
          <ul className="mt-3 divide-y divide-slate-100">
            {alerts.slice(0, 5).map(item => (
              <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <span>{item.name}</span>
                <span className="font-medium text-amber-700">{item.current_stock} {item.unit} · {item.stock_status === 'OUT_OF_STOCK' ? 'Out of stock' : 'Low stock'}</span>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-slate-500">No active stock alerts.</p>}
      <div className="mt-4 flex flex-wrap gap-3 text-sm font-medium text-brand-700">
        <Link className="flex items-center gap-1" to="/inventory?action=ingredient"><Package size={16} /> Add ingredient</Link>
        <Link className="flex items-center gap-1" to="/purchases?action=purchase"><Truck size={16} /> Record purchase</Link>
        <Link className="flex items-center gap-1" to="/wastage?action=wastage"><Trash2 size={16} /> Record wastage</Link>
      </div>
    </section>
  )
}
