import { useEffect, useState } from 'react'
import { Outlet, NavLink, Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity as ActivityIcon, LayoutDashboard, ShoppingBag, ChartNoAxesCombined,
  Utensils, Package, Truck, Trash2, FileUp, FileBarChart, Workflow, History,
  Settings, LogOut, Menu as MenuIcon, X, Plus, ChevronDown, UserCircle,
  PanelLeftClose, PanelLeftOpen,
} from 'lucide-react'
import { adminApi } from '../api/admin'
import { useAuth } from '../hooks/useAuth'

const navigation = [
  { label: 'Business intelligence', items: [
    ['Dashboard', '/dashboard', LayoutDashboard],
    ['Sales', '/sales', ShoppingBag],
    ['Profitability', '/profitability', ChartNoAxesCombined],
    ['Menu intelligence', '/menu', Utensils],
  ] },
  { label: 'Operations', items: [
    ['Inventory', '/inventory', Package],
    ['Purchases', '/purchases', Truck],
    ['Wastage', '/wastage', Trash2],
    ['Import data', '/imports', FileUp],
  ] },
  { label: 'Administration', items: [
    ['Reports', '/reports', FileBarChart],
    ['Pipeline monitor', '/pipeline', Workflow, true],
    ['Activity history', '/activity', History],
    ['Settings', '/settings', Settings],
  ] },
]

const quickActions = [
  ['Sales management', '/sales', ShoppingBag],
  ['Record purchase', '/purchases?action=purchase', Truck],
  ['Record wastage', '/wastage?action=wastage', Trash2],
  ['Add ingredient', '/inventory?action=ingredient', Package],
  ['Import report', '/imports', FileUp],
]

const preferenceKey = 'foodpulse.sidebar.collapsed'

export default function DashboardLayout() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [restaurantName, setRestaurantName] = useState('')
  useEffect(() => {
    let active = true
    let request = 0
    const load = async () => { const id = ++request; try { const result = await adminApi.getSettings(); if (active && id === request) setRestaurantName(result.restaurant.name || '') } catch { /* keep last known name */ } }
    setRestaurantName('')
    if (user) load()
    window.addEventListener('foodpulse:restaurant-updated', load)
    return () => { active = false; window.removeEventListener('foodpulse:restaurant-updated', load) }
  }, [user?.id, user?.restaurant_id])
  const [mobileOpen, setMobileOpen] = useState(false)
  const [quickOpen, setQuickOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(preferenceKey) === 'true' }
    catch { return false }
  })

  useEffect(() => {
    try { localStorage.setItem(preferenceKey, String(collapsed)) } catch { /* Storage unavailable */ }
  }, [collapsed])

  useEffect(() => {
    const onKeyDown = event => {
      if (event.key === 'Escape') {
        setMobileOpen(false)
        setQuickOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const page = navigation.flatMap(group => group.items)
    .find(item => item[1] === location.pathname)
  const name = user?.full_name || user?.email || 'Account'
  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }
  // Mobile always shows labels, even if desktop navigation is collapsed.
  const labelClass = collapsed ? 'lg:hidden' : ''
  const itemAlign = collapsed ? 'lg:justify-center lg:px-0' : ''
  const toggleLabel = collapsed ? 'Expand sidebar' : 'Collapse sidebar'

  return (
    <div className="min-h-screen bg-slate-50">
      <style>{`
        .fp-sidebar-scroll { scrollbar-width: none; -ms-overflow-style: none; }
        .fp-sidebar-scroll::-webkit-scrollbar { display: none; }
      `}</style>

      {mobileOpen && (
        <button type="button" aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 lg:hidden print:hidden" />
      )}

      <aside id="foodpulse-sidebar" aria-label="Main navigation"
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-slate-900 text-white transition-[width,transform] duration-[250ms] ease-in-out motion-reduce:transition-none print:hidden ${
          collapsed ? 'lg:w-20' : 'lg:w-64'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>

        <div className={`flex min-h-[88px] shrink-0 items-center justify-between border-b border-slate-700 p-6 ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}>
          <Link to="/dashboard" aria-label="FoodPulse dashboard" title="FoodPulse dashboard"
            onClick={() => setMobileOpen(false)} className="flex min-w-0 items-center gap-3">
            <div className="shrink-0 rounded-xl bg-teal-600 p-2"><ActivityIcon size={23} /></div>
            <div className={`min-w-0 ${labelClass}`}>
              <p className="text-xl font-bold">FoodPulse</p>
              <p className="whitespace-nowrap text-xs text-slate-400">Restaurant intelligence</p>
            </div>
          </Link>
          <button type="button" aria-label="Close menu" onClick={() => setMobileOpen(false)}
            className="shrink-0 rounded-lg p-1 hover:bg-slate-800 lg:hidden"><X size={20} /></button>
        </div>

        <nav aria-label="FoodPulse modules" className={`fp-sidebar-scroll min-h-0 flex-1 space-y-5 overflow-y-auto overflow-x-hidden overscroll-contain p-4 ${collapsed ? 'lg:space-y-3 lg:px-3' : ''}`}>
          {navigation.map(group => (
            <section key={group.label} aria-label={group.label}>
              <p className={`mb-2 px-3 text-[10px] font-semibold uppercase tracking-widest text-slate-400 ${labelClass}`}>{group.label}</p>
              {collapsed && <div aria-hidden="true" className="mx-2 mb-3 hidden border-t border-slate-700 lg:block" />}
              <div className="space-y-1">
                {group.items.filter(item => !item[3] || user?.role === 'OWNER').map(([label, path, Icon]) => (
                  <NavLink key={path} to={path} title={label} aria-label={label}
                    onClick={() => { setMobileOpen(false); setQuickOpen(false) }}
                    className={({ isActive }) => `flex min-h-[42px] items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-300 ${itemAlign} ${
                      isActive ? 'bg-teal-600 font-medium text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}>
                    <Icon size={18} className="shrink-0" aria-hidden="true" />
                    <span className={`whitespace-nowrap ${labelClass}`}>{label}</span>
                  </NavLink>
                ))}
              </div>
            </section>
          ))}
        </nav>

        <div className={`shrink-0 border-t border-slate-700 p-4 ${collapsed ? 'lg:px-3' : ''}`}>
          <div title={`${name} · ${user?.role || ''}`} className={`mb-4 flex items-center gap-3 ${collapsed ? 'lg:justify-center' : ''}`}>
            <UserCircle size={32} className="shrink-0 text-slate-400" />
            <div className={`min-w-0 ${labelClass}`}>
              <p className="truncate text-sm font-medium">{name}</p>
              <p className="text-xs text-slate-400">{user?.role}</p>
            </div>
          </div>
          <button type="button" title="Sign out" aria-label="Sign out" onClick={handleLogout}
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 hover:text-white ${itemAlign}`}>
            <LogOut size={18} className="shrink-0" /><span className={labelClass}>Sign out</span>
          </button>
        </div>
      </aside>

      <div className={`min-w-0 transition-[padding] duration-[250ms] ease-in-out motion-reduce:transition-none print:pl-0 ${collapsed ? 'lg:pl-20' : 'lg:pl-64'}`}>
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b bg-white px-4 py-4 lg:px-8 print:hidden">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" aria-label="Open navigation" aria-controls="foodpulse-sidebar" aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(true)} className="rounded-lg p-2 hover:bg-slate-100 lg:hidden"><MenuIcon size={23} /></button>
            <button type="button" title={toggleLabel} aria-label={toggleLabel} aria-controls="foodpulse-sidebar" aria-expanded={!collapsed}
              onClick={() => setCollapsed(v => !v)}
              className="hidden shrink-0 items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 hover:text-teal-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600 lg:flex">
              {collapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
            </button>
            <div className="min-w-0">
              <p className="truncate text-xs text-slate-400">{restaurantName || 'FoodPulse workspace'}</p>
              <p className="truncate font-semibold">{page?.[0] || 'Dashboard'}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <div className="relative">
              <button type="button" aria-expanded={quickOpen} onClick={() => setQuickOpen(v => !v)}
                className="flex items-center gap-2 rounded-lg bg-teal-600 px-3 py-2.5 text-sm font-medium text-white hover:bg-teal-700">
                <Plus size={17} /><span className="hidden sm:inline">Quick actions</span><ChevronDown size={15} />
              </button>
              {quickOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-xl border bg-white p-2 shadow-xl">
                  {quickActions.map(([label, path, Icon]) => (
                    <Link key={path} to={path} onClick={() => setQuickOpen(false)} className="flex items-center gap-3 rounded-lg p-3 text-sm hover:bg-slate-50">
                      <Icon size={17} className="shrink-0 text-teal-600" />{label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
            <Link to="/settings" aria-label="Account settings" title="Account settings" onClick={() => setQuickOpen(false)} className="rounded-full border p-2 text-slate-600 hover:bg-slate-100"><UserCircle size={22} /></Link>
          </div>
        </header>
        <main className="min-w-0 p-4 lg:p-8 print:p-0"><Outlet /></main>
      </div>
    </div>
  )
}
