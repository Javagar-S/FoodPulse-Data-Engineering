import { useRef, useState } from 'react'
import { UploadCloud, FileSpreadsheet, LoaderCircle, Download, AlertTriangle, CheckCircle2 } from 'lucide-react'
import { importsApi } from '../../api/imports'
import { dataQualityApi } from '../../api/dataQuality'
import { exportCsv } from '../../utils/exportCsv'
import DataQualityReport from './DataQualityReport'
import { parseQuality, canonicalMapping, canImportCleaned } from '../../utils/qualityContract'
import { fields, automaticMapping, parsePreview, backendMapping, normalizeBatch, parseValidation } from '../../utils/importMapping'

const control = 'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm'
const primary = 'rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40'
const errorText = e => String(e.response?.data?.message || e.response?.data?.error || e.message || 'Request failed')
const cleanedFile = (file, quality) => new File([quality.cleaned_csv], 'cleaned_' + file.name.replace(/\.(csv|xlsx)$/i, '') + '.csv', { type: 'text/csv' })
const count = n => n == null ? '—' : Number(n).toLocaleString('en-IN')
function sourceHint(file, channels) {
  const tokens = file.name.toUpperCase().split(/[^A-Z0-9]+/).map(t => t === 'WEB' ? 'WEBSITE' : t)
  const matches = channels.filter(c => tokens.includes(String(c.code).toUpperCase()))
  return matches.length === 1 ? matches[0].code : ''
}
// ISO dates and actual Date values need no DMY/MDY decision. Other formats
// require explicit confirmation unless sampled numeric dates prove one convention.
function dateHint(rows, columns, mapping) {
  const col = mapping.order_date
  if (!col || !rows.length) return ''
  let dmy = false, mdy = false, ambiguous = false
  for (const row of rows) {
    const v = String((Array.isArray(row) ? row[columns.indexOf(col)] : row[col]) ?? '').trim()
    if (!v) continue
    if (/^\d{4}-\d{2}-\d{2}(?:$|[ T])/.test(v)) continue
    const m = v.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-]\d{4}(?:$|[ T])/)
    if (!m) return ''
    const a = Number(m[1]), b = Number(m[2])
    if (a > 12 && b <= 12) dmy = true
    else if (b > 12 && a <= 12) mdy = true
    else if (a <= 12 && b <= 12) ambiguous = true
    else return ''
  }
  // A sample cannot establish the format of unseen ambiguous rows.
  if (dmy && mdy || ambiguous) return ''
  return mdy ? 'MDY' : 'DMY'
}
function mappingIssue(mapping) {
  const missing = fields.filter(f => f.required && !mapping[f.key]).map(f => f.label)
  const values = Object.values(mapping).filter(Boolean)
  return missing.length ? 'Missing required columns: ' + missing.join(', ') : new Set(values).size !== values.length ? 'A column is mapped more than once.' : ''
}
export default function SmartImportWizard({ channels, onImported }) {
  const [jobs, setJobs] = useState([])
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [notice, setNotice] = useState('')
  const lock = useRef(false)
  const nextId = useRef(0)
  const patch = (id, changes) => setJobs(old => old.map(j => j.id === id ? { ...j, ...changes } : j))
  const ready = jobs.filter(j => j.state === 'ready')
  const unknown = jobs.some(j => j.state === 'uncertain')
  const readyOrders = ready.reduce((sum,j) => sum + Number(j.validation?.valid_orders || 0), 0)
  async function analyze(job) {
    patch(job.id, { state: 'analyzing', error: '', quality: null, validation: null })
    try {
      let { columns, rows, mapping, source, dateFormat } = job
      if (!columns) {
        const parsed = parsePreview(await importsApi.inspectColumns(job.file))
        columns = parsed.columns; rows = parsed.rows; mapping = automaticMapping(columns)
        // Only auto-select DMY for a complete ISO-only preview; the backend
        // recognizes ISO independently. For non-ISO files ask once per file.
        dateFormat = job.dateFormat || (Number(parsed.totalRows) === rows.length ? dateHint(rows, columns, mapping) : '')
        if (!dateFormat && rows.length && rows.every(row => /^\d{4}-\d{2}-\d{2}(?:$|[ T])/.test(String((Array.isArray(row) ? row[columns.indexOf(mapping.order_date)] : row[mapping.order_date]) ?? '').trim()))) dateFormat = 'DMY'
        patch(job.id, { columns, rows, mapping, dateFormat })
      }
      const issue = mappingIssue(mapping)
      if (!source || !dateFormat || issue) {
        patch(job.id, { state: 'attention', error: issue || 'Confirm the missing source or date convention.' }); return
      }
      const quality = parseQuality(await dataQualityApi.validate(job.file, source, backendMapping(mapping, columns), dateFormat))
      patch(job.id, { quality })
      if (quality.rejected_rows !== 0 || !quality.candidate_orders || typeof quality.cleaned_csv !== 'string') {
        patch(job.id, { state: 'attention', error: 'No importable clean orders, or unresolved data quality issues. Review the report.' }); return
      }
      const validation = parseValidation(await importsApi.preview(cleanedFile(job.file, quality), source, canonicalMapping))
      patch(job.id, { validation, state: canImportCleaned(quality, validation) ? 'ready' : 'attention', error: canImportCleaned(quality, validation) ? '' : 'Server validation did not approve this file. Check duplicates and rejected orders.' })
    } catch (e) { patch(job.id, { state: 'attention', error: errorText(e) }) }
  }
  async function addFiles(list) {
    if (lock.current || unknown) return
    lock.current = true; setBusy(true); setConfirmed(false); setNotice('')
    try {
      const incoming = Array.from(list)
      const accepted = incoming.filter(f => /\.(csv|xlsx)$/i.test(f.name) && f.size > 0 && f.size <= 10*1024*1024)
      const newJobs = accepted.slice(0, Math.max(0, 20-jobs.length)).map(file => ({ id: ++nextId.current, file, source: sourceHint(file,channels), dateFormat: '', state: 'queued', error: '' }))
      if (newJobs.length !== incoming.length) setNotice('Some files were skipped. Use CSV/XLSX, 1 byte–10 MB each, maximum 20 queued files.')
      setJobs(old => [...old,...newJobs])
      for (const job of newJobs) await analyze(job)
    } finally { lock.current = false; setBusy(false) }
  }
  async function retry(job) {
    if (lock.current || unknown) return
    lock.current = true; setBusy(true); setConfirmed(false)
    try { await analyze(job) } finally { lock.current = false; setBusy(false) }
  }
  function edit(job, changes) {
    setConfirmed(false)
    patch(job.id, { ...changes, state: 'attention', quality: null, validation: null, error: 'Settings changed. Analyze this file again.' })
  }
  async function commit() {
    if (lock.current || !confirmed || !ready.length || unknown) return
    lock.current = true; setBusy(true); setConfirmed(false); setNotice('')
    try {
      for (const job of ready) {
        patch(job.id, { state: 'checking' })
        let validation
        try {
          // Re-preview each file after earlier files have committed, so overlapping
          // batches are checked against the latest database state.
          validation = parseValidation(await importsApi.preview(cleanedFile(job.file,job.quality),job.source,canonicalMapping))
          if (!canImportCleaned(job.quality,validation) || JSON.stringify([validation.valid_orders,validation.duplicate_orders,validation.rejected_orders]) !== JSON.stringify([job.validation.valid_orders,job.validation.duplicate_orders,job.validation.rejected_orders])) {
            patch(job.id,{state:'attention',validation,error:'Validation changed since review. Analyze again before importing.'}); continue
          }
        } catch(e) { patch(job.id,{state:'attention',error:errorText(e)}); continue }
        patch(job.id,{state:'importing'})
        try {
          const result = normalizeBatch(await importsApi.importSales(cleanedFile(job.file,job.quality),job.source,canonicalMapping))
          if (!result || String(result.status || '').toUpperCase() !== 'COMPLETED') {
            patch(job.id,{state:'uncertain',result,error:'Server outcome needs review. Check history before retrying.'}); break
          }
          patch(job.id,{state:'done',result})
        } catch(e) { patch(job.id,{state:'uncertain',error:errorText(e)+' — Check history before retrying.'}); break }
      }
    } finally { lock.current=false; setBusy(false); onImported?.() }
  }
  return <section className="space-y-5 rounded-xl border bg-white p-5">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">Smart import</h2><p className="text-sm text-slate-500">Upload reports. FoodPulse prepares them automatically.</p></div><button className={control} onClick={()=>exportCsv('foodpulse_sales_template.csv',fields.map(f=>f.key),[])}><Download size={16} className="mr-2 inline"/> CSV template</button></header>
    <label onDragOver={e=>{e.preventDefault();setDragging(true)}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);addFiles(e.dataTransfer.files)}} className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-8 ${dragging?'border-brand-600 bg-brand-50':'border-slate-300'} ${busy||unknown?'opacity-60':''}`}>
      <UploadCloud className="text-brand-600" size={36}/><strong>Drop sales reports or browse</strong><span className="text-sm text-slate-500">CSV / XLSX · Multiple files · 10 MB per file</span><input className="sr-only" type="file" multiple accept=".csv,.xlsx" disabled={busy||unknown} onChange={e=>{addFiles(e.target.files);e.target.value=''}}/>
    </label>
    {notice&&<p role="status" className="rounded-lg bg-amber-50 p-3 text-sm">{notice}</p>}
    {jobs.length>0&&<div className="grid gap-3 sm:grid-cols-3">{[['Files queued',jobs.length],['Ready to import',ready.length],['Valid orders (before overlap recheck)',readyOrders]].map(([label,value])=><div key={label} className="rounded-xl border p-4"><p className="text-sm text-slate-500">{label}</p><strong className="text-2xl">{count(value)}</strong></div>)}</div>}
    {jobs.map(job=><article key={job.id} className="space-y-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center gap-3"><FileSpreadsheet className="text-brand-600"/><div className="min-w-0 flex-1"><p className="break-all font-medium">{job.file.name}</p><p className="text-xs text-slate-500">{job.source||'Unknown source'} · {job.dateFormat||'Date format not confirmed'} · {job.state}</p></div>{['analyzing','checking','importing'].includes(job.state)?<LoaderCircle className="animate-spin"/>:job.state==='ready'||job.state==='done'?<CheckCircle2 className="text-green-600"/>:<AlertTriangle className="text-amber-600"/>}{!busy&&!['done','uncertain'].includes(job.state)&&<button className={control} onClick={()=>{setConfirmed(false);setJobs(old=>old.filter(j=>j.id!==job.id))}}>Remove</button>}</div>
      {job.error&&<p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{job.error}</p>}
      {!['done','uncertain'].includes(job.state)&&<details open={job.state==='attention'?true:undefined} className="rounded-lg bg-slate-50 p-3"><summary className="cursor-pointer text-sm font-medium">Source, date format and column mapping</summary><div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-sm">Sales source<select className={`${control} mt-1 w-full`} disabled={busy} value={job.source} onChange={e=>edit(job,{source:e.target.value})}><option value="">Choose source</option>{channels.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></label><label className="text-sm">Date convention<select className={`${control} mt-1 w-full`} disabled={busy} value={job.dateFormat} onChange={e=>edit(job,{dateFormat:e.target.value})}><option value="">Confirm format</option><option value="DMY">DD/MM/YYYY or ISO</option><option value="MDY">MM/DD/YYYY or ISO</option></select></label></div>{job.columns&&<div className="mt-3 grid gap-2 sm:grid-cols-2">{fields.map(f=><label key={f.key} className="text-xs text-slate-600">{f.label}{f.required?' *':''}<select className={`${control} mt-1 w-full`} disabled={busy} value={job.mapping?.[f.key]||''} onChange={e=>edit(job,{mapping:{...job.mapping,[f.key]:e.target.value},...(f.key==='order_date'?{dateFormat:''}:{})})}><option value="">Not mapped</option>{job.columns.map(c=><option key={c}>{c}</option>)}</select></label>)}</div>}<button disabled={busy||unknown} className={`${primary} mt-3`} onClick={()=>retry(job)}>Analyze again</button></details>}
      {job.quality&&<details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Data quality report</summary><DataQualityReport report={job.quality}/></details>}
      {job.validation&&<div className="flex flex-wrap gap-4 text-sm"><span>Valid: {count(job.validation.valid_orders)}</span><span>Duplicates: {count(job.validation.duplicate_orders)}</span><span>Rejected: {count(job.validation.rejected_orders)}</span></div>}
      {job.validation?.errors?.length>0&&<details><summary className="cursor-pointer text-sm">Server rejection details</summary><pre className="whitespace-pre-wrap break-all text-xs">{JSON.stringify(job.validation.errors.slice(0,100),null,2)}</pre></details>}
      {job.result&&<p className="text-sm">Status: {job.result.status||'Unknown'} · Imported: {count(job.result.imported_orders)} · Duplicates: {count(job.result.duplicate_orders)} · Rejected: {count(job.result.rejected_orders)}</p>}
    </article>)}
    {ready.length>0&&!unknown&&<div className="space-y-3 rounded-xl border border-teal-200 bg-teal-50 p-4"><p className="text-sm">Only ready files will be imported. Files requiring attention remain untouched.</p><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>I confirm the displayed sales sources, date conventions and automatic mappings. Missing optional expenses genuinely mean zero.</label><button className={primary} disabled={busy||!confirmed} onClick={commit}>Import {ready.length} ready {ready.length===1?'file':'files'}</button></div>}
    {unknown&&<div className="rounded-lg bg-amber-50 p-3 text-sm">An import outcome is uncertain. Check Import history and operational orders before retrying. Remaining files have not been submitted after the uncertain outcome.<button className={`${control} mt-2 block`} disabled={busy} onClick={()=>{setJobs(old=>old.filter(j=>j.state!=='uncertain'));setConfirmed(false)}}>I reviewed history — dismiss uncertain batch</button></div>}
    {!busy&&jobs.some(j=>j.state==='done')&&<button className={control} onClick={()=>setJobs(old=>old.filter(j=>j.state!=='done'))}>Clear completed files</button>}
    <p className="text-xs text-slate-500">Imported orders use the existing operational database API. Warehouse analytics require a successful ETL refresh. Historical stock behavior follows your existing backend.</p>
  </section>
}
