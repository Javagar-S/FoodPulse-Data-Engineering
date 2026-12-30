import { LoginExtras } from './Account'
import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'

import {
  Activity,
  Eye,
  EyeOff,
  Mail,
  LockKeyhole,
  ArrowRight,
  LoaderCircle,
  ChartNoAxesCombined,
  Package,
  Database,
} from 'lucide-react'

import { useAuth } from '../hooks/useAuth'

export default function Login() {
  const navigate = useNavigate()

  const {
    login,
    isAuthenticated,
    loading,
  } = useAuth()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoaderCircle
          className="animate-spin text-brand-600"
          size={36}
        />
      </div>
    )
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    setError('')
    setSubmitting(true)

    try {
      await login(email.trim(), password)

      navigate('/dashboard', { replace: true })
    } catch (err) {
      if (err.response?.status === 401) {
        setError('Invalid email or password.')
      } else {
        setError('Unable to sign in. Please check your backend connection.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const features = [
    {
      icon: ChartNoAxesCombined,
      title: 'Sales Intelligence',
      text: 'Understand your restaurant performance.',
    },
    {
      icon: Package,
      title: 'Inventory Management',
      text: 'Track stock, food costs and wastage.',
    },
    {
      icon: Database,
      title: 'Business Analytics',
      text: 'Make informed, data-driven decisions.',
    },
  ]

  return (
    <main className="grid min-h-screen lg:grid-cols-2">

      {/* Branding section */}

      <section className="hidden flex-col justify-between bg-sidebar p-12 text-white lg:flex">

        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-brand-600 p-3">
            <Activity size={28} />
          </div>

          <h1 className="text-2xl font-bold">
            FoodPulse
          </h1>
        </div>

        <div>
          <h2 className="text-5xl font-bold leading-tight">
            Smarter decisions.
            <span className="block text-teal-400">
              Better restaurants.
            </span>
          </h2>

          <p className="mt-6 max-w-lg text-lg text-slate-400">
            Manage your restaurant operations and business
            intelligence through one centralized platform.
          </p>

          <div className="mt-10 space-y-6">

            {features.map((feature) => {
              const Icon = feature.icon

              return (
                <div
                  key={feature.title}
                  className="flex items-start gap-4"
                >
                  <div className="rounded-xl bg-slate-800 p-3 text-teal-400">
                    <Icon size={22} />
                  </div>

                  <div>
                    <h3 className="font-semibold">
                      {feature.title}
                    </h3>

                    <p className="mt-1 text-sm text-slate-400">
                      {feature.text}
                    </p>
                  </div>
                </div>
              )
            })}

          </div>
        </div>

        <p className="text-sm text-slate-500">
          FoodPulse · Restaurant Business Intelligence
        </p>

      </section>

      {/* Login section */}

      <section className="flex items-center justify-center bg-white p-6 sm:p-12">

        <div className="w-full max-w-md">

          <div className="mb-8 flex items-center gap-2 lg:hidden">
            <Activity className="text-brand-600" />
            <span className="text-xl font-bold">FoodPulse</span>
          </div>

          <h2 className="text-4xl font-bold text-slate-900">
            Welcome back
          </h2>

          <p className="mt-3 text-slate-500">
            Sign in to manage your restaurant.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-6 rounded-lg bg-red-50 p-4 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="mt-8 space-y-6"
          >

            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-sm font-medium"
              >
                Email address
              </label>

              <div className="relative">
                <Mail
                  size={18}
                  className="absolute left-4 top-4 text-slate-400"
                />

                <input
                  id="email"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  placeholder="Enter your email"
                  className="w-full rounded-xl border border-slate-300 py-3 pl-12 pr-4 outline-none focus:border-brand-600 focus:ring-2 focus:ring-teal-100"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-2 block text-sm font-medium"
              >
                Password
              </label>

              <div className="relative">

                <LockKeyhole
                  size={18}
                  className="absolute left-4 top-4 text-slate-400"
                />

                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-slate-300 py-3 pl-12 pr-12 outline-none focus:border-brand-600 focus:ring-2 focus:ring-teal-100"
                />

                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-3.5 text-slate-400"
                >
                  {showPassword ? (
                    <EyeOff size={20} />
                  ) : (
                    <Eye size={20} />
                  )}
                </button>

              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 py-4 font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <LoaderCircle className="animate-spin" size={20} />
                  Signing in...
                </>
              ) : (
                <>
                  Sign in
                  <ArrowRight size={20} />
                </>
              )}
            </button>

          </form>
          <LoginExtras />

          <p className="mt-8 text-center text-sm text-slate-400">
            FoodPulse Restaurant Analytics Platform
          </p>

        </div>

      </section>

    </main>
  )
}