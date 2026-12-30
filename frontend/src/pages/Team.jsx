import { useState, useEffect } from 'react'
import api from '../api/client'
import { panel, control, primary } from '../utils/adminUI'

const url = '/settings/users'
const blank = { full_name: '', email: '', password: '' }

export default function Team() {
  const [rows, setRows] = useState(null)
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    let live = true
    api.get(url).then(({data}) => {
      if (!Array.isArray(data)) throw Error()
      if (live) setRows(data)
    }).catch(() => { if (live) setError('Unable to load managers. Refresh to retry.') })
    return () => { live = false }
  }, [])
  function edit(row) {
    setError(''); setNotice('')
    setForm({...blank, ...row})
  }
  async function save(row, payload) {
    setBusy(true); setError(''); setNotice('')
    try {
      const {data} = row.id ? await api.patch(url+'/'+row.id, payload) : await api.post(url, payload)
      setRows(list => [data, ...list.filter(u => u.id !== data.id)])
      setForm(null)
      setNotice(data.full_name + (data.is_active ? ' has manager access.' : ' no longer has access.'))
    } catch(e) { setError(e.response?.data?.error || 'Unable to save changes.') }
    finally { setBusy(false) }
  }
  const restoring = form?.is_active === false
  function submit(e) {
    e.preventDefault()
    const {full_name, email, password} = form
    const payload = restoring ? {is_active:true} : {full_name,email}
    if (password) payload.password = password
    save(form, payload)
  }
  return <section className={panel}>
    <div className="flex flex-wrap justify-between items-center gap-3">
      <div><h2 className="font-semibold">User management</h2>
      <p className="text-sm text-slate-500">Manage who can sign in as a manager at this restaurant.</p></div>
      {!form && rows && <button className={primary} disabled={busy} onClick={()=>edit(blank)}>+ Add manager</button>}
    </div>
    {form && <form onSubmit={submit} className="my-4 rounded-xl bg-slate-50 p-4 space-y-3">
      <h3 className="font-medium">{restoring ? 'Restore access for '+form.email : form.id ? 'Edit manager' : 'New manager'}</h3>
      <div className="grid gap-3 md:grid-cols-3">
      {Object.keys(blank).map(key => {
        const pass = key === 'password'
        if (restoring && !pass) return null
        const optional = pass && form.id && !restoring && form.email === rows.find(u=>u.id===form.id)?.email
        return <label key={key} className="text-sm">{pass ? 'New password'+(optional?' (optional)':'') : key==='email'?'Email':'Full name'}
          <input className={control+' mt-1 w-full'} type={pass?'password':key==='email'?'email':'text'}
            required={!optional} autoComplete={pass?'new-password':'off'} disabled={busy}
            minLength={pass?12:1} maxLength={pass?128:150} value={form[key]}
            onChange={e=>setForm({...form,[key]:e.target.value})}/>
        </label>
      })}
      </div>
      <p className="text-sm text-slate-600">Use 12–128 characters. Changing email requires a new password. Share credentials privately.</p>
      <button disabled={busy} className={primary}>{busy?'Saving…':'Save'}</button>
      <button type="button" disabled={busy} className="ml-4 text-sm" onClick={()=>{setForm(null);setError('')}}>Cancel</button>
    </form>}
    {error && <p role="alert" className="mt-3 text-red-700">{error}</p>}
    {notice && <p role="status" className="mt-3 text-emerald-700">{notice}</p>}
    {!rows && !error && <p>Loading…</p>}
    {rows?.length===0 && <p className="mt-4 text-sm">No managers yet.</p>}
    {rows?.map(u=><div key={u.id} className="mt-4 flex flex-wrap items-center gap-4 border-t pt-4 text-sm">
      <div className="mr-auto break-all"><strong>{u.full_name}</strong><p>{u.email}</p></div>
      <span className={u.is_active?'text-emerald-700':'text-slate-500'}>{u.is_active?'Active':'Disabled'}</span>
      <button disabled={busy||!!form} className={control} onClick={()=>edit(u)}>{u.is_active?'Edit':'Restore access'}</button>
      {u.is_active && <button disabled={busy||!!form} className="text-red-700" onClick={()=>{
        if(window.confirm('Remove website access for '+u.email+'? Activity history will be kept.')) save(u,{is_active:false})
      }}>Remove access</button>}
    </div>)}
  </section>
}
