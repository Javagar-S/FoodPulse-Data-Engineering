import {useRef, useState} from 'react'
import {useAuth} from '../../hooks/useAuth'
import api from '../../api/client'

export default function RevertImport({batch, refresh}) {
  const {user}=useAuth()
  const dialog=useRef(null)
  const flight=useRef(false)
  const [preview,setPreview]=useState(null)
  const [reason,setReason]=useState('')
  const [phrase,setPhrase]=useState('')
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState(false)
  const [done,setDone]=useState(false)
  if(user?.role!=='OWNER'||!batch.id||Number(batch.imported_orders)<1)return null
  if(batch.status==='REVERTED')return <span className="text-xs text-slate-500">Already reverted</span>
  const url='/imports/'+batch.id+'/revert'
  const required='REVERT '+batch.id
  const allowed=!!preview && phrase===required && reason.trim().length>=5
  function close(){
    if(busy)return
    dialog.current.close()
    if(done)refresh()
  }
  async function open(){
    if(flight.current)return
    flight.current=true
    setDone(false);setMessage('');setPreview(null);setReason('');setPhrase('');setBusy(true)
    dialog.current.showModal()
    try{
      const {data}=await api.get(url,{timeout:60000})
      if(!data?.preview||data.batch_id!==Number(batch.id)||data.orders!==Number(batch.imported_orders))throw Error()
      setPreview(data)
    }catch(e){
      const detail=e.response?.data?.error
      setMessage(typeof detail==='string'?detail:'Preview unavailable. Refresh history and check your connection.')
    }finally{flight.current=false;setBusy(false)}
  }
  async function confirm(){
    if(!allowed||flight.current)return
    flight.current=true;setBusy(true)
    try{
      const {data}=await api.post(url,{reason:reason.trim(),confirmation:phrase,preview:preview.preview},{timeout:120000})
      if(data?.status!=='REVERTED'||data.cancelled!==preview.orders)throw Error()
      setMessage(data.cancelled+' orders cancelled. Refresh warehouse analytics with your next successful ETL run.')
    }catch(e){
      const detail=e.response?.data?.error
      setMessage(typeof detail==='string'?detail:'Could not confirm the result. Check Import history and Sales before retrying.')
    }finally{setDone(true);setPreview(null);setBusy(false);flight.current=false}
  }
  return <>
    <button type="button" onClick={open} disabled={busy} className="mt-2 text-sm font-medium text-red-700">Revert</button>
    <dialog ref={dialog} aria-label="Review import reversal" onCancel={e=>{e.preventDefault();close()}}
      className="fixed inset-0 m-auto max-h-[90vh] w-[95vw] max-w-lg overflow-y-auto whitespace-normal rounded-2xl bg-white p-6 text-left text-sm shadow-xl backdrop:bg-slate-900/50">
      <h2 className="text-lg font-bold">Review import #{batch.id}</h2>
      <p className="my-2 break-all text-slate-600">{batch.filename} · {batch.source}</p>
      {busy&&<p role="status">{preview?'Cancelling orders…':'Checking original orders…'}</p>}
      {message&&<p role="status" className="my-4 rounded-lg bg-slate-100 p-4">{message}</p>}
      {preview&&<div className="space-y-4">
        <div className="rounded-lg bg-red-50 p-4 text-red-900">
          <b>{preview.orders} orders will be cancelled · ₹{preview.gross} gross</b>
          <p className="mt-1">{preview.duplicates} duplicates and {preview.rejected} rejected orders are excluded.</p>
        </div>
        <p className="break-all">Order references (up to 8) — {preview.sample.join(', ')}</p>
        <p>This action has no undo button. Cancelled orders remain in Sales and their IDs stay reserved. Stock and existing S3 files stay unchanged.</p>
        <label className="block">Reason for reverting
          <textarea className="mt-1 block w-full rounded-lg border p-2" disabled={busy} maxLength={250} value={reason}
            placeholder="At least 5 characters" onChange={e=>setReason(e.target.value)}/>
        </label>
        <label className="block">Type <strong>{required}</strong> to confirm
          <input autoComplete="off" className="mt-1 block w-full rounded-lg border p-2" disabled={busy} value={phrase} onChange={e=>setPhrase(e.target.value)}/>
        </label>
      </div>}
      <div className="mt-5 flex justify-end gap-3">
        <button type="button" disabled={busy} className="rounded-lg border px-4 py-2" onClick={close}>{preview?'Keep orders':'Close'}</button>
        {preview&&<button type="button" className="rounded-lg bg-red-700 px-4 py-2 text-white disabled:opacity-40" disabled={!allowed||busy} onClick={confirm}>Revert import</button>}
      </div>
    </dialog>
  </>
}
