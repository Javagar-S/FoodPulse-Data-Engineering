import {useEffect, useState} from 'react'
import {Link, useNavigate, useLocation} from 'react-router-dom'
import axios from 'axios'
import api from '../api/client'
import {useAuth} from '../hooks/useAuth'
import {panel, control, primary} from '../utils/adminUI'

const publicApi = axios.create({baseURL: api.defaults?.baseURL || import.meta.env.VITE_API_BASE_URL, timeout:15000})

function PasswordForm({mode, token}) {
  const {logout} = useAuth()
  const navigate = useNavigate()
  const [busy,setBusy] = useState(false)
  const [notice,setNotice] = useState('')
  const [error,setError] = useState('')
  const [visible,setVisible] = useState(false)
  const forgot = mode==='forgot'
  const change = mode==='change'

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const fields = new FormData(e.currentTarget)
    setNotice('')
    setError('')
    const password = fields.get('password')
    if (!forgot && password!==fields.get('confirm')) return setError('Passwords do not match.')
    const body = forgot ? {email:fields.get('email').trim()} :
      {new_password:password, ...(change ? {current_password:fields.get('current')} : {token})}
    setBusy(true)
    try {
      await (change ? api : publicApi).post('/auth/'+mode+'-password',body)
      if (forgot) {
        setNotice('If this account is active, check your inbox and spam folder. The link expires in 15 minutes.')
      } else {
        logout()
        navigate('/login',{replace:true,state:{changed:true}})
      }
    } catch (err) {
      const status = err.response?.status
      setError(status===429 ? 'Too many attempts. Try again in 15 minutes.' :
        status===503 ? 'Email recovery is unavailable. Contact your FoodPulse administrator.' :
        status===400 && typeof err.response.data?.error==='string' ? err.response.data.error :
        'Could not complete your request. Please try again.')
    } finally {setBusy(false)}
  }

  function field(name,label) {
    const email = name==='email'
    const current = name==='current'
    return <label className="block text-sm font-medium">{label}
      <input name={name} autoComplete={email?'username':current?'current-password':'new-password'}
        className={control+' mt-1 block w-full'} type={email?'email':visible?'text':'password'}
        minLength={email||current?1:12} maxLength={email?150:current?1024:128} required />
    </label>
  }

  return <form className="space-y-4" onSubmit={submit}>
    {forgot && field('email','Email address')}
    {change && field('current','Current password')}
    {!forgot && <>
      {field('password','New password (12–128 characters)')}
      {field('confirm','Confirm new password')}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={visible}
        onChange={()=>setVisible(!visible)}/>Show passwords</label>
      <p className="text-sm text-slate-600">You’ll need to sign in again on all devices.</p>
    </>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
    <button className={primary+' w-full'} disabled={busy}>{busy?'Please wait…':forgot?'Send reset link':'Save new password'}</button>
  </form>
}

export function Recovery() {
  const location = useLocation()
  const [token] = useState(()=>new URLSearchParams(location.hash.slice(1)).get('reset'))
  const forgot = location.pathname==='/forgot-password'
  useEffect(()=>{
    if (location.hash) window.history.replaceState(window.history.state,'',window.location.pathname)
  },[location.hash])
  return <main className="grid min-h-screen place-items-center bg-slate-50 p-5">
    <section className={panel+' w-full max-w-md space-y-5'}>
      <p className="font-bold text-brand-700">FoodPulse</p>
      <h1 className="text-2xl font-bold">{forgot?'Forgot your password?':'Choose a new password'}</h1>
      {forgot && <p className="text-sm text-slate-600">Enter the email you use to sign in to FoodPulse.</p>}
      {forgot||token ? <PasswordForm mode={forgot?'forgot':'reset'} token={token}/> : <p>Open the link in your email again.</p>}
      {!forgot && <Link className="block text-sm text-brand-700" to="/forgot-password">Request another link</Link>}
      <Link className="block text-sm font-medium text-brand-700" to="/login">Back to sign in</Link>
    </section>
  </main>
}

export function AccountSecurity() {
  const [rows,setRows] = useState(null)
  useEffect(()=>{
    let active=true
    api.get('/auth/history').then(({data})=>{if(active)setRows(Array.isArray(data)?data:false)})
      .catch(()=>{if(active)setRows(false)})
    return ()=>{active=false}
  },[])
  return <div className="grid gap-5 xl:grid-cols-2">
    <section className={panel}>
      <h2 className="mb-4 font-semibold">Change your password</h2>
      <PasswordForm mode="change"/>
    </section>
    <section className={panel}>
      <h2 className="mb-4 font-semibold">Your recent account activity</h2>
      {rows===null?'Loading…':rows===false?'Could not load activity. Refresh to retry.':
        !rows.length?'No recent activity.':rows.map((r,i)=>
        <div key={i} className="flex flex-wrap justify-between gap-2 border-b py-2 text-sm">
          <span>{r.kind}</span><time className="text-slate-600">{new Date(r.at).toLocaleString('en-IN')}</time>
        </div>)}
    </section>
  </div>
}

// Observe the existing Axios instance without replacing its interceptors.
export function useAccountSession() {
  const {logout} = useAuth()
  const navigate = useNavigate()
  useEffect(()=>{
    const chain = api.interceptors?.response
    if (!chain) return
    const id = chain.use(undefined, error=>{
      const config = error?.config || {}
      const path = (config.url || '').split('?')[0].replace(/\/$/,'')
      if (path.endsWith('/auth/login')) {
        if (error.response?.status===429) window.dispatchEvent(new Event('fp11-limited'))
      } else if (error?.response?.status===401 &&
                 (config.headers?.Authorization || config.headers?.authorization) &&
                 !['/login','/forgot-password','/reset-password'].includes(window.location.pathname)) {
        const current = api.defaults?.headers?.common?.Authorization
        const sent = config.headers.Authorization || config.headers.authorization
        if (!current || current===sent) {
          logout()
          navigate('/login',{replace:true, state:{fpEnded:true}})
        }
      }
      return Promise.reject(error)
    })
    return ()=>chain.eject(id)
  },[logout,navigate])
}

export function LoginExtras() {
  const {state} = useLocation()
  const [limited,setLimited] = useState(false)
  useEffect(()=>{
    const show=()=>setLimited(true)
    window.addEventListener('fp11-limited',show)
    return ()=>window.removeEventListener('fp11-limited',show)
  },[])
  return <div className="mt-4 space-y-2 text-sm">
    {limited ? <p role="alert" className="text-amber-800">Too many attempts. Try again in 15 minutes.</p>
      : state?.changed ? <p role="status" className="text-emerald-700">Password updated. Sign in again.</p>
      : state?.fpEnded && <p role="status" className="text-amber-800">Your session ended. Please sign in again.</p>}
    <Link className="block text-right font-semibold text-brand-700 hover:underline" to="/forgot-password">Forgot password?</Link>
  </div>
}
