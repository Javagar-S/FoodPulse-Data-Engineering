import { AccountSecurity } from './Account'
import Team from './Team'
import { useEffect, useState } from 'react'
import { Store, UserCircle, Pencil, ShieldCheck } from 'lucide-react'
import Drawer from '../components/common/Drawer'

import { adminApi } from '../api/admin'

import { LoadState } from '../components/common/AdminUI'
import { control, primary } from '../utils/adminUI'

const permissions = [
  ['Manage website access', true, false],
  ['View business analytics', true, true],
  ['Manage sales', true, true],
  ['Manage menu and recipes', true, true],
  ['Manage inventory', true, true],
  ['Import sales reports', true, true],
  ['Export business reports', true, true],
  ['View activity history', true, true],
  ['Monitor pipeline', true, false],
  ['Modify restaurant profile', true, false],
]

export default function Settings() {

  const [editing, setEditing] = useState(false)
  const [securityOpen, setSecurityOpen] = useState(false)
  const [data, setData] = useState(null)
  const [form, setForm] = useState({})

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {

    let active = true

    adminApi.getSettings()
      .then(result => {

        if (!active) return

        setData(result)

        setForm({
          name: result.restaurant.name || '',
          address: result.restaurant.address || '',
          email: result.restaurant.email || '',
          phone: result.restaurant.phone || '',
        })
      })
      .catch(err => {
        if (active) {
          setError(
            err.response?.data?.error ||
            'Unable to load settings'
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }

  }, [])

  const owner = data?.account.role === 'OWNER'

  const save = async event => {

    event.preventDefault()

    if (!owner || saving) return

    setSaving(true)
    setSaveError('')
    setNotice('')

    try {

      const result =
        await adminApi.updateRestaurant(form)

      setData(old => ({ ...old, restaurant: result }))
      setForm({ name: result.name || '', address: result.address || '', phone: result.phone || '', email: result.email || '' })

      setEditing(false)
      window.dispatchEvent(new Event('foodpulse:restaurant-updated'))
      setNotice(
        'Restaurant profile updated successfully.'
      )

    } catch (err) {

      setSaveError(
        err.response?.data?.error ||
        'Unable to save restaurant settings'
      )

    } finally {
      setSaving(false)
    }
  }

  const editProfile = () => {
    const r = data.restaurant
    setForm({ name: r.name || '', address: r.address || '', email: r.email || '', phone: r.phone || '' })
    setSaveError('')
    setNotice('')
    setEditing(true)
  }
  const surface = 'rounded-xl border border-slate-200 bg-white p-4 sm:p-5'
  const button = 'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50'
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <header><h1 className="text-2xl font-semibold text-slate-900">Settings</h1><p className="mt-1 text-sm text-slate-500">Restaurant and account management</p></header>
      <LoadState loading={loading} error={error}>
        {data && <>
          <section className={surface}>
            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-xl bg-teal-50 p-3 text-teal-700"><Store size={24}/></div>
              <div className="min-w-0 flex-1"><p className="text-xs font-medium text-slate-500">Restaurant profile</p><h2 className="break-words text-xl font-semibold">{data.restaurant.name || 'Restaurant name not set'}</h2></div>
              {owner && <button type="button" className={button} onClick={editProfile}><Pencil size={15}/> Edit profile</button>}
            </div>
            <dl className="mt-4 grid gap-x-6 gap-y-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
              {[["Business email",data.restaurant.email],["Phone number",data.restaurant.phone],["Business address",data.restaurant.address],["Currency",data.restaurant.currency]].map(([label,value])=><div key={label} className="min-w-0"><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 break-words text-sm font-medium text-slate-800">{value || 'Not provided'}</dd></div>)}
            </dl>
            {notice && <p role="status" className="mt-3 text-sm text-green-700">{notice}</p>}
          </section>
          <section className={surface}>
            <h2 className="mb-3 text-base font-semibold">Your account</h2>
            <div className="flex flex-wrap items-center gap-3"><UserCircle size={42} className="shrink-0 text-teal-700"/><div className="min-w-0 flex-1"><p className="font-semibold">{data.account.full_name}</p><p className="break-all text-sm text-slate-500">{data.account.email}</p></div><span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium">{data.account.role}</span></div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3"><div><p className="text-sm font-medium">Account security & login history</p><p className="text-xs text-slate-500">Manage your password and review recent sign-ins.</p></div><button type="button" className={button} aria-expanded={securityOpen} onClick={()=>setSecurityOpen(v=>!v)}>{securityOpen?'Hide account security':'View login history & security'}</button></div>
            {securityOpen && <div className="mt-3 space-y-3"><AccountSecurity /></div>}
          </section>
          {owner && <Team />}
          <details className={surface}>
            <summary className="cursor-pointer text-sm font-semibold"><ShieldCheck size={17} className="mr-2 inline text-teal-700"/> Intended access permissions</summary>
            <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50"><tr><th className="p-2">Permission</th><th className="p-2">Owner</th><th className="p-2">Manager</th></tr></thead><tbody>{permissions.map(([label,a,b])=><tr key={label} className="border-b border-slate-100"><td className="p-2">{label}</td><td className="p-2">{a?'Allowed':'Restricted'}</td><td className="p-2">{b?'Allowed':'Restricted'}</td></tr>)}</tbody></table></div>
          </details>
          <Drawer title="Edit restaurant profile" open={editing} busy={saving} onClose={()=>{if(!saving)setEditing(false)}}>
            {editing && <form onSubmit={save} className="space-y-4">
              {[["name","Restaurant name","text",100],["address","Business address","text",250],["phone","Phone number","tel",20],["email","Business email","email",120]].map(([key,label,type,max])=><label key={key} className="block text-sm font-medium">{label}<input type={type} value={form[key]??''} maxLength={max} required={key==='name'} disabled={saving} onChange={e=>setForm(old=>({...old,[key]:e.target.value}))} className={`${control} mt-1 w-full`}/></label>)}
              {saveError && <p role="alert" className="text-sm text-red-600">{saveError}</p>}
              <div className="flex justify-end gap-2"><button type="button" className={button} disabled={saving} onClick={()=>setEditing(false)}>Cancel</button><button type="submit" className={primary} disabled={saving}>{saving?'Saving…':'Save profile'}</button></div>
            </form>}
          </Drawer>
        </>}
      </LoadState>
    </div>
  )
}
