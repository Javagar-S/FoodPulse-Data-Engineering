import { useCallback, useState } from 'react'
import { useAdminRequest } from '../hooks/useAdminRequest'

import { adminApi } from '../api/admin'
import { exportCsv } from '../utils/exportCsv'

import Drawer from '../components/common/Drawer'

import { LoadState } from '../components/common/AdminUI'
import { dateTime, control } from '../utils/adminUI'

import AdaptiveTable from '../components/common/AdaptiveTable'
import { RefreshCw, Download, Eye } from 'lucide-react'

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


  const [hideDemo, setHideDemo] = useState(false)
  const [user, setUser] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [search, setSearch] = useState('')
  const [entity, setEntity] = useState('')
  const [action, setAction] = useState('')

  const [refresh, setRefresh] = useState(0)

  const [detail, setDetail] = useState(null)

  const load = useCallback(() => adminApi.getActivity(), [])
  const { data, loading, error } = useAdminRequest(refresh, load)
  const rows = data || []

  const userLabel = row => row.user_name || row.username || row.user_full_name || (row.user_id == null ? 'System / unknown' : `User #${row.user_id}`)
  const day = value => { const d = new Date(value); if (!value || !Number.isFinite(d.getTime())) return ''; const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d); const get = k => parts.find(p=>p.type===k)?.value; return `${get('year')}-${get('month')}-${get('day')}` }
  const visible = rows.filter(row =>
    (!hideDemo || friendly(row.action) !== 'Demo load') &&
    (!user || String(row.user_id) === user) &&
    (!from || (day(row.created_at) && day(row.created_at) >= from)) &&
    (!to || (day(row.created_at) && day(row.created_at) <= to)) &&
    (!entity || row.entity_type === entity) &&
    (!action || row.action === action) &&
    `${userLabel(row)} ${row.user_id} ${row.entity_id} ${row.entity_type} ${friendly(row.entity_type)} ${row.action} ${friendly(row.action)} ${row.reason}`
      .toLowerCase()
      .includes(search.trim().toLowerCase())
  ).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at))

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

  const headings = ['Activity','Date and time','Record','Reason','Details']
  const reset = () => {setSearch('');setEntity('');setAction('');setUser('');setFrom('');setTo('');setHideDemo(false)}
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-semibold">Activity history</h1><p className="mt-1 text-sm text-slate-500">Recorded business changes · latest 100 available records</p></div><button type="button" className={`${control} inline-flex items-center gap-2`} disabled={loading} onClick={()=>setRefresh(v=>v+1)}><RefreshCw size={16} className={loading?'animate-spin':''}/>Refresh</button></header>
      <LoadState loading={loading} error={error}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600"><strong className="text-slate-900">{rows.length} activities</strong><span>{rows.filter(r=>r.entity_type==='ORDER').length} order changes</span><span>{rows.filter(r=>['INGREDIENT','STOCK_MOVEMENT'].includes(r.entity_type)).length} inventory changes</span><span>{new Set(rows.filter(r=>r.user_id!=null).map(r=>r.user_id)).size} users</span></div>
        <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-[180px] flex-1 text-xs text-slate-500">Search<input aria-label="Search activity" value={search} onChange={e=>setSearch(e.target.value)} placeholder="User, action, record or reason" className={`${control} mt-1 w-full`}/></label>
            {[["Record type",entity,setEntity,'entity_type'],["Action",action,setAction,'action'],["User",user,setUser,'user_id']].map(([label,value,set,key])=><label key={key} className="text-xs text-slate-500">{label}<select value={value} onChange={e=>set(e.target.value)} className={`${control} mt-1 block max-w-full`}><option value="">All</option>{[...new Set(rows.map(r=>r[key]).filter(v=>v!=null&&v!==''))].map(v=><option key={v} value={v}>{key==='user_id'?userLabel(rows.find(r=>r.user_id===v)):friendly(v)}</option>)}</select></label>)}
            <label className="text-xs text-slate-500">From (IST)<input type="date" value={from} max={to||undefined} onChange={e=>setFrom(e.target.value)} className={`${control} mt-1 block`}/></label><label className="text-xs text-slate-500">To (IST)<input type="date" value={to} min={from||undefined} onChange={e=>setTo(e.target.value)} className={`${control} mt-1 block`}/></label>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3"><label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={hideDemo} onChange={e=>setHideDemo(e.target.checked)}/>Hide demo setup activities</label><button type="button" className="text-sm font-medium text-teal-700" onClick={reset}>Clear filters</button><button type="button" disabled={!visible.length} className={`${control} ml-auto inline-flex items-center gap-2 disabled:opacity-50`} onClick={()=>exportCsv('foodpulse_activity_history.csv',['id','user_id','action','entity_type','entity_id','reason','created_at','old_values','new_values'],visible)}><Download size={15}/>Export CSV</button></div>
          {from && to && from>to && <p role="alert" className="mt-2 text-sm text-red-600">Start date must not be after end date.</p>}
          <AdaptiveTable preferenceKey="activity-refined" headings={headings} required={['Activity','Details']} defaultSize={10} resetKey={JSON.stringify([search,entity,action,user,from,to,hideDemo])}>
            {visible.map(row=><tr key={row.id} className="hover:bg-slate-50"><td className="px-3 py-2"><p className="font-medium">{friendly(row.action)}</p><p className="text-xs text-slate-500">{userLabel(row)}</p></td><td className="px-3 py-2 text-slate-600">{dateTime(row.created_at)}</td><td className="px-3 py-2">{friendly(row.entity_type)} #{row.entity_id}</td><td className="max-w-[260px] truncate px-3 py-2 text-slate-500" title={row.reason||''}>{row.reason||'—'}</td><td className="px-3 py-2"><button type="button" onClick={()=>setDetail(row)} className="inline-flex items-center gap-1 text-sm font-medium text-teal-700"><Eye size={15}/>View changes</button></td></tr>)}
          </AdaptiveTable>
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
                {' · '}{userLabel(detail)}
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
