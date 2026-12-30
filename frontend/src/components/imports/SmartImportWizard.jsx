import { useRef, useState } from 'react'
import { UploadCloud, ArrowRight, CheckCircle2, Download, LoaderCircle } from 'lucide-react'
import api from '../../api/client'
import { importsApi } from '../../api/imports'
import { dataQualityApi } from '../../api/dataQuality'
import { fields, normalizeBatch, parseValidation } from '../../utils/importMapping'
import { parseQuality, canonicalMapping, canImportCleaned } from '../../utils/qualityContract'
import { exportCsv } from '../../utils/exportCsv'
import DataQualityReport from './DataQualityReport'
import {analyse,keys,prepare,value,explain} from './smartImport'

const button='inline-flex items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40'
const border='rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:opacity-60'
const card='rounded-xl border border-slate-200 bg-white p-5 space-y-4'
const title='font-semibold text-slate-900'
const csvFile=(csv,name)=>new File([csv],name,{type:'text/csv'})
const label=k=>fields.find(f=>f.key===k)?.label || k
const missingFields=map=>fields.filter(f=>f.required&&!map[f.key])
const describe=(h,i)=> (Number(i)+1)+' · '+(h||'Unnamed column')

export default function ImportWizard({channels,onImported}){
  const [channel,setChannel]=useState('')
  const source=channel||channels[0]?.code||''
  const [format,setFormat]=useState('DMY')
  const [data,setData]=useState(null)
  const [mapping,setMap]=useState({})
  const [edits,setEdits]=useState({})
  const [report,setReport]=useState(null)
  const [validation,setValidation]=useState(null)
  const [page,setPage]=useState(0)
  const [dirty,setDirty]=useState(false)
  const [confirmed,setConfirmed]=useState(false)
  const [busy,setBusy]=useState('')
  const [error,setError]=useState('')
  const [result,setResult]=useState(null)
  const [uncertain,setUncertain]=useState(false)
  const [expanded,setExpanded]=useState(false)
  const lock=useRef(false)
  const columns=data?.columns||[]
  const missing=missingFields(mapping)
  const selected=Object.values(mapping).filter(x=>x && !x.startsWith('fixed:'))
  const unused=columns.flatMap((h,i)=>selected.includes(String(i))?[]:[describe(h,i)])
  const defaults=fields.filter(f=>!f.required&&!mapping[f.key])
  const repeated=new Set(selected).size!==selected.length
  const ready=!dirty&&!uncertain&&canImportCleaned(report,validation)
  const eligible=source && channels.some(c=>c.code===source)
  const editCount=Object.keys(edits).length
  const cleaned=(quality,sheet=data)=>csvFile(quality.cleaned_csv,'cleaned_'+sheet.name.replace(/\.(csv|xlsx)$/i,'').slice(0,100)+'.csv')
  const start=message=>{lock.current=true;setBusy(message);setError('');setConfirmed(false)}
  const end=()=>{lock.current=false;setBusy('')}
  function clear(){
    setReport(null);setValidation(null);setDirty(false);setPage(0)
    setError('');setConfirmed(false)
  }
  function reset(){
    clear();setData(null);setChannel('');setMap({});setEdits({});setResult(null);setUncertain(false);setExpanded(false)
  }
  function remap(next){
    if(editCount && !window.confirm('Changing columns will clear your row corrections. Continue?')) return
    clear();setMap(next);setEdits({});setExpanded(true)
  }
  async function validate(sheet,map,changes){
    clear()
    setBusy('Checking orders and menu items…')
    const input=csvFile(prepare(sheet,map,changes),'mapped.csv')
    const quality=parseQuality(await dataQualityApi.validate(input,source,canonicalMapping,format))
    if(quality.source_rows!==sheet.rows.length) throw Error('Row count changed during validation. Check blank lines or quoted cells.')
    setReport(quality)
    if(!quality.rejected_rows && quality.candidate_orders>0){
      const file=cleaned(quality,sheet)
      const check=parseValidation(await importsApi.preview(file,source,canonicalMapping))
      setValidation(check)
      if(!canImportCleaned(quality,check)) setError('Order checks did not agree. Review the feedback and validate again before importing.')
    }
  }
  async function load(file){
    if(!file||lock.current||!eligible) return
    reset()
    setChannel(source)
    start('Reading headings…')
    try{
      if(!/\.(csv|xlsx)$/i.test(file.name)||!file.size||file.size>10485760) throw Error('Choose a nonempty CSV or XLSX up to 10 MB.')
      const form=new FormData()
      form.append('file',file)
      const {data:raw}=await api.post('/imports/prepare',form,{timeout:90000,headers:{'Content-Type':'multipart/form-data'}})
      if(!Array.isArray(raw?.columns)||!Array.isArray(raw.rows)) throw Error('Unexpected file response. Check the import service.')
      const found=analyse(raw.columns)
      const sheet={...raw,...found,name:file.name}
      setData(sheet);setMap(found.mapping)
      const conflicts=fields.some(f=>found.options[f.key].length>1)
      const review=missingFields(found.mapping).length>0||conflicts||raw.short.length>0
      setExpanded(review)
      if(!review) await validate(sheet,found.mapping,{})
    }catch(e){setError(explain(e))}finally{end()}
  }
  async function recheck(){
    if(lock.current||missing.length||repeated||!eligible)return
    start('Checking…')
    try{await validate(data,mapping,edits)}catch(e){setError(explain(e))}finally{end()}
  }
  function edit(i,key,text){
    setEdits(old=>({...old,[i+':'+key]:text}))
    setDirty(true);setValidation(null);setConfirmed(false);setError('')
  }
  async function commit(){
    if(!confirmed||!ready||lock.current||!eligible)return
    start('Saving orders…')
    try{
      const batch=normalizeBatch(await importsApi.importSales(cleaned(report),source,canonicalMapping))
      if(batch.id==null&&batch.imported_orders==null) throw Error('Unexpected response')
      setResult(batch)
    }catch{
      setUncertain(true)
      setError('Save status unknown. Check Import history and Sales before starting another import. This file will not be retried automatically.')
    }finally{end();onImported?.()}
  }
  if(result)return <section className={card} role="status">
    <h3 className={title}>Import result · {result.status||'Check history'}</h3>
    <p>{result.imported_orders??'—'} imported · {result.duplicate_orders??'—'} duplicates · {result.rejected_orders??'—'} rejected</p>
    {result.errors && <pre className="max-h-48 overflow-auto text-xs">{JSON.stringify(result.errors,null,2)}</pre>}
    <p className="text-sm">Check Sales for saved orders. Warehouse analytics update after the next successful pipeline run.</p>
    <button className={button} onClick={reset}>Import another report</button>
  </section>

  const issues=report?.issues||[]
  const first=data?.rows.find(r=>r.length)||[]
  const allMissing=missing.map(f=>f.label).join(', ')
  const problems=new Set(issues.map(item=>item.row-2))
  const conflicts=new Set(issues.filter(x=>x.message.includes('Conflicting')).map(x=>String(x.order_id)))
  const visible=[]
  if(data) data.rows.forEach((r,i)=>{
    if(r.length && (!issues.length||problems.has(i)||conflicts.has(String(value(r,i,'external_order_id',mapping,edits)).trim()))) visible.push(i)
  })
  const size=8
  const current=Math.min(page,Math.max(0,Math.ceil(visible.length/size)-1))
  return <div className="min-w-0 space-y-4">
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-semibold">Import sales</h2>
          <p className="text-sm text-slate-500">Choose the source and drop a report. Nothing is saved until you confirm.</p></div>
        <button className={border} onClick={()=>exportCsv('foodpulse_template.csv',keys,[])}><Download size={15} className="mr-2 inline"/>Template</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">Sales channel
          <select className={border+' mt-1 w-full'} value={source} disabled={!!busy||!!data} onChange={e=>setChannel(e.target.value)}>
            {channels.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}
          </select></label>
        <label className="text-sm font-medium">Date format · ISO dates work with either
          <select className={border+' mt-1 w-full'} value={format} disabled={!!busy||uncertain} onChange={e=>{setFormat(e.target.value);clear()}}>
            <option value="DMY">Day / month / year (India)</option><option value="MDY">Month / day / year (US)</option>
          </select></label>
      </div>
      {!eligible&&<p role="alert">Select an active sales channel before uploading.</p>}
      {!data?<label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-teal-300 bg-teal-50 p-8 text-center focus-within:ring-2"
        onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();load(e.dataTransfer.files[0])}}>
        <UploadCloud className="text-teal-700" size={32}/><strong>Drop a sales report or browse files</strong>
        <span className="text-sm">CSV or XLSX · First sheet · Up to 10 MB and 10,000 rows</span>
        <input type="file" className="sr-only" disabled={!!busy||!eligible} accept=".csv,.xlsx" onChange={e=>{load(e.target.files[0]);e.target.value=''}}/>
      </label>:<div className="flex flex-wrap items-center justify-between gap-3">
        <p className="break-all text-sm"><b>{data.name}</b> {data.sheet&&' · '+data.sheet+' (first of '+data.sheets+')'} · {data.rows.length} rows · {columns.length} columns</p>
        <button className={border} disabled={!!busy} onClick={()=>{if(!editCount||window.confirm('Discard corrections and choose a new file?'))reset()}}>{uncertain?'Start over after checking history':'Replace file'}</button>
      </div>}
      {busy&&<p role="status" className="text-sm text-teal-800"><LoaderCircle size={18} className="mr-2 inline animate-spin"/>{busy}</p>}
    </section>
    {error&&<p className="rounded-xl bg-red-50 p-4 text-sm text-red-800" role="alert">{error}</p>}
    {data&&!uncertain&&<>
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className={title}>{selected.length} mapped · {unused.length} ignored · {missing.length} required fields missing</h3>
          <button className={border} aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'Hide columns':'Review columns'}</button>
        </div>
        <p className="text-xs leading-6 text-slate-600">{fields.filter(f=>mapping[f.key]).map(f=>f.label+' ← '+(mapping[f.key].startsWith('fixed:')?(mapping[f.key].slice(6)||'By row'):describe(columns[mapping[f.key]],mapping[f.key]))).join(' · ')}</p>
        {!!unused.length&&<p className="break-words text-sm text-slate-600">Ignored columns (excluded from sales) — {unused.join(', ')}</p>}
        {!!defaults.length&&<p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Unmapped expenses will be zero — {defaults.map(f=>f.label).join(', ')}. Map them below if your report includes these amounts.</p>}
        {!!data.short.length&&<p className="text-sm text-amber-900">Short CSV rows — {data.short.slice(0,20).join(', ')}. Missing trailing cells are blank. Check these rows for shifted values before confirming.</p>}
        {!!missing.length&&<p role="alert" className="text-sm text-red-700">Needed — {allMissing}. Choose a column or enter values by row. Check historical prices and costs against the original report.</p>}
        {repeated&&<p role="alert">Use each source column only once.</p>}
        {expanded&&<div className="space-y-2">
          <p className="text-xs text-slate-600">Numbers show the original column positions. The first data row appears beside each selection. ★ Required.</p>
          {fields.map(f=>{
            const key=f.key
            const matches=data.options[key]
            return <div key={key} className="grid items-center gap-2 border-t py-2 sm:grid-cols-3">
              <label htmlFor={'map-'+key} className="text-sm font-medium">{f.required?'★ ':''}{f.label}
                {matches.length>1&&!mapping[key]&&<span className="block text-amber-800">Multiple matches — choose one</span>}</label>
              <select id={'map-'+key} className={border+' min-w-0'} disabled={!!busy} value={mapping[key]||''} onChange={e=>remap({...mapping,[key]:e.target.value})}>
                <option value="">{f.required?'Choose a column':'Use zero'}</option>
                {columns.map((h,i)=><option key={i} value={i} disabled={selected.includes(String(i))&&mapping[key]!==String(i)}>{describe(h,i)}</option>)}
                {key==='order_type'&&['DELIVERY','TAKEAWAY','DINE_IN'].map(t=><option key={t} value={'fixed:'+t}>All orders — {t}</option>)}
                <option value={'fixed:'}>Enter by row</option>
              </select>
              <span className="truncate text-sm text-slate-500">{mapping[key]==='fixed:'?'Fill in the table below':value(first,-1,key,mapping,{})||'—'}</span>
            </div>
          })}
          <button className={border} disabled={!!busy} onClick={()=>remap(data.mapping)}>Restore suggested matches</button>
        </div>}
        {!report&&<button className={button} disabled={!!busy||!!missing.length||repeated||!eligible} onClick={recheck}>Validate report <ArrowRight size={16}/></button>}
      </section>
      {!missing.length&&<section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className={title}>{issues.length?'Fix flagged rows':'Review and edit rows'}</h3>
          {!!issues.length&&<button className={border} onClick={()=>exportCsv('foodpulse_issues.csv',['row','order_id','field','message'],issues)}>Download shown issues</button>}
        </div>
        {!!issues.length&&<p className="text-sm text-red-800">{report.total_issues} issues · {report.rejected_rows} rows held. Correct highlighted cells and recheck. A problem with one item holds its whole order. {report.total_issues>issues.length?'Showing the first '+issues.length+' issues. Recheck to see remaining issues.':''}</p>}
        {dirty&&<p role="status" className="text-sm font-semibold text-amber-800">Changes pending. Recheck to update any earlier warnings.</p>}
        <p className="text-xs text-slate-600">Original row numbers include the heading. Scroll right to see every field. Changing an order ID can regroup items.</p>
        <div className="max-h-96 overflow-auto rounded-lg border">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 z-10 bg-slate-100"><tr><th className="p-3">Row</th>
              {fields.filter(f=>mapping[f.key]).map(f=><th className="min-w-40 p-2" key={f.key}>{f.label}</th>)}</tr></thead>
            <tbody>{visible.slice(current*size,current*size+size).map(i=>{
              const errors=issues.filter(x=>x.row===i+2)
              return <tr key={i} className={data.short.includes(i+2)?'border-t align-top bg-amber-50':'border-t align-top'}>
                <th className="sticky left-0 bg-white p-3">{i+2}</th>
                {fields.filter(f=>mapping[f.key]).map(({key})=>{
                  const issue=errors.find(x=>x.field===key)
                  return <td key={key} className="p-1">
                    <input aria-label={'Row '+(i+2)+' '+label(key)} aria-invalid={!!issue} disabled={!!busy}
                      value={value(data.rows[i],i,key,mapping,edits)} onChange={e=>edit(i,key,e.target.value)}
                      className={'w-full min-w-36 rounded border p-2 '+(issue?'border-red-400 bg-red-50':(i+':'+key in edits)?'bg-teal-50':'border-transparent')}/>
                    {issue&&<p className="p-1 text-xs text-red-800">{issue.message}</p>}
                  </td>
                })}
              </tr>
            })}</tbody>
          </table>
        </div>
        {data.short.length>0&&<p className="text-xs text-amber-800">Short rows need review. A missing separator in the middle of a row can move data into the wrong column.</p>}
        {issues.length>0&&<ul className="space-y-1 text-sm text-red-800">
          {issues.filter(x=>visible.slice(current*size,current*size+size).includes(x.row-2)).map((x,i)=><li key={i}>Row {x.row} · {label(x.field)} — {x.message}</li>)}
        </ul>}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button className={border} disabled={!current} onClick={()=>setPage(current-1)}>Previous</button>
          <span>{current+1} / {Math.max(1,Math.ceil(visible.length/size))} · {visible.length} rows</span>
          <button className={border} disabled={(current+1)*size>=visible.length} onClick={()=>setPage(current+1)}>Next</button>
          <button className={button+' ml-auto'} disabled={!!busy||repeated||!eligible} onClick={recheck}>Recheck {editCount?editCount+' edits':'report'}</button>
        </div>
      </section>}
      {report&&!dirty&&<>
        <section className={card}>
          <h3 className={title}>{ready?'Ready for confirmation':report.rejected_rows?'Corrections required':!report.candidate_orders?'No new orders':'Checking order totals'}</h3>
          <p className="text-sm">{report.candidate_orders} candidate orders · {report.duplicate_orders} existing orders · {report.rejected_rows} rejected rows</p>
          {validation?.errors?.length>0&&<pre className="max-h-48 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(validation.errors.slice(0,50),null,2)}</pre>}
          {validation?.duplicates?.length>0&&<details><summary>Existing orders</summary><pre className="max-h-40 overflow-auto text-xs">{JSON.stringify(validation.duplicates.slice(0,100),null,2)}</pre></details>}
          {ready&&<>
            <p className="text-sm text-teal-800"><CheckCircle2 size={16} className="mr-1 inline"/>Validated {validation.valid_orders} new orders for {source}. Existing orders are skipped.</p>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={!!busy} onChange={e=>setConfirmed(e.target.checked)}/>I checked the channel, date format, matched columns, ignored fields and corrections. Blank or unmapped optional amounts mean zero.</label>
            <button className={button} disabled={!confirmed||!!busy||!eligible} onClick={commit}>Confirm import</button>
          </>}
        </section>
        <details className={card}><summary className="cursor-pointer font-semibold">Cleaning details and normalized preview</summary>
          <DataQualityReport report={report}/>
        </details>
      </>}
    </>}
  </div>
}
