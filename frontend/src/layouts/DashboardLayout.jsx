import { useState } from 'react'

import {
  Outlet,
  NavLink,
  Link,
  useLocation,
  useNavigate,
} from 'react-router-dom'

import {
  Activity as ActivityIcon,
  LayoutDashboard,
  ShoppingBag,
  ChartNoAxesCombined,
  Utensils,
  Package,
  Truck,
  Trash2,
  FileUp,
  FileBarChart,
  Workflow,
  History,
  Settings,
  LogOut,
  Menu as MenuIcon,
  X,
  Plus,
  ChevronDown,
  UserCircle,
} from 'lucide-react'

import { useAuth } from '../hooks/useAuth'

const navigation = [
  {
    label: 'Business intelligence',
    items: [
      ['Dashboard', '/dashboard', LayoutDashboard],
      ['Sales', '/sales', ShoppingBag],
      ['Profitability', '/profitability', ChartNoAxesCombined],
      ['Menu intelligence', '/menu', Utensils],
    ],
  },
  {
    label: 'Operations',
    items: [
      ['Inventory', '/inventory', Package],
      ['Purchases', '/purchases', Truck],
      ['Wastage', '/wastage', Trash2],
      ['Import data', '/imports', FileUp],
    ],
  },
  {
    label: 'Administration',
    items: [
      ['Reports', '/reports', FileBarChart],
      ['Pipeline monitor', '/pipeline', Workflow, true],
      ['Activity history', '/activity', History],
      ['Settings', '/settings', Settings],
    ],
  },
]

export default function DashboardLayout() {

  const { user, logout } = useAuth()

  const location = useLocation()
  const navigate = useNavigate()

  const [mobileOpen, setMobileOpen] = useState(false)
  const [quickOpen, setQuickOpen] = useState(false)

  const page = navigation
    .flatMap(group => group.items)
    .find(item => item[1] === location.pathname)

  const handleLogout = () => {

    logout()
    navigate('/login', { replace: true })
  }

  const quickActions = [
    ['Sales management', '/sales', ShoppingBag],
    ['Record purchase', '/purchases?action=purchase', Truck],
    ['Record wastage', '/wastage?action=wastage', Trash2],
    ['Add ingredient', '/inventory?action=ingredient', Package],
    ['Import report', '/imports', FileUp],
  ]

  return (
    <div className="min-h-screen bg-slate-50">

      {mobileOpen && (
        <button
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 lg:hidden print:hidden"
        />
      )}

      <aside className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-slate-900 text-white transition-transform print:hidden ${
        mobileOpen
          ? 'translate-x-0'
          : '-translate-x-full lg:translate-x-0'
      }`}>

        <div className="flex items-center justify-between border-b border-slate-700 p-6">

          <Link
            to="/dashboard"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-3"
          >

            <div className="rounded-xl bg-teal-600 p-2">
              <ActivityIcon size={23} />
            </div>

            <div>
              <p className="text-xl font-bold">
                FoodPulse
              </p>
              <p className="text-xs text-slate-400">
                Restaurant intelligence
              </p>
            </div>

          </Link>

          <button
            aria-label="Close menu"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden"
          >
            <X size={20} />
          </button>

        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto p-4">

          {navigation.map(group => (
            <section key={group.label}>

              <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                {group.label}
              </p>

              <div className="space-y-1">

                {group.items
                  .filter(item =>
                    !item[3] || user?.role === 'OWNER'
                  )
                  .map(([name, path, Icon]) => (

                    <NavLink
                      key={path}
                      to={path}
                      onClick={() => setMobileOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${
                          isActive
                            ? 'bg-teal-600 font-medium text-white'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`
                      }
                    >
                      <Icon size={18} />
                      {name}
                    </NavLink>

                  ))}

              </div>

            </section>
          ))}

        </nav>

        <div className="border-t border-slate-700 p-4">

          <div className="mb-4 flex items-center gap-3">

            <UserCircle size={32}
              className="shrink-0 text-slate-400"
            />

            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {user?.full_name || user?.email}
              </p>

              <p className="text-xs text-slate-400">
                {user?.role}
              </p>
            </div>

          </div>

          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"
          >
            <LogOut size={18} />
            Sign out
          </button>

        </div>

      </aside>

      <div className="lg:pl-64 print:pl-0">

        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b bg-white px-4 py-4 lg:px-8 print:hidden">

          <div className="flex min-w-0 items-center gap-3">

            <button
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden"
            >
              <MenuIcon size={23} />
            </button>

            <div className="min-w-0">
              <p className="text-xs text-slate-400">
                FoodPulse workspace
              </p>

              <p className="truncate font-semibold">
                {page?.[0] || 'Dashboard'}
              </p>
            </div>

          </div>

          <div className="flex items-center gap-3">

            <div className="relative">

              <button
                aria-expanded={quickOpen}
                onClick={() => setQuickOpen(v => !v)}
                onKeyDown={e => {
                  if (e.key === 'Escape') setQuickOpen(false)
                }}
                className="flex items-center gap-2 rounded-lg bg-teal-600 px-3 py-2.5 text-sm font-medium text-white"
              >
                <Plus size={17} />
                <span className="hidden sm:inline">
                  Quick actions
                </span>
                <ChevronDown size={15} />
              </button>

              {quickOpen && (

                <div className="absolute right-0 mt-2 w-56 rounded-xl border bg-white p-2 shadow-xl">

                  {quickActions.map(([label, path, Icon]) => (
                    <Link
                      key={path}
                      to={path}
                      onClick={() => setQuickOpen(false)}
                      className="flex items-center gap-3 rounded-lg p-3 text-sm hover:bg-slate-50"
                    >
                      <Icon size={17}
                        className="text-teal-600"
                      />
                      {label}
                    </Link>
                  ))}

                </div>

              )}

            </div>

            <Link
              to="/settings"
              aria-label="Account settings"
              className="rounded-full border p-2 text-slate-600"
            >
              <UserCircle size={22} />
            </Link>

          </div>

        </header>

        <main className="p-4 lg:p-8 print:p-0">
          <Outlet />
        </main>

      </div>

    </div>
  )
}
