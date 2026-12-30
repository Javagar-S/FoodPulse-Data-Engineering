import { AccountSecurity } from './Account'
import Team from './Team'
import { useEffect, useState } from 'react'

import { adminApi } from '../api/admin'

import { PageHeader, LoadState } from '../components/common/AdminUI'
import { panel, control, primary } from '../utils/adminUI'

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

  return (
    <div className="space-y-6">

      <PageHeader
        title="Settings"
        description="Manage your restaurant profile and account information."
      />

      <LoadState loading={loading} error={error}>

        {data && (
          <>

            <div className="grid gap-5 xl:grid-cols-2">

              <section className={panel}>

                <h2 className="font-semibold">
                  Restaurant profile
                </h2>

                <p className="mt-1 text-xs text-slate-500">
                  {owner
                    ? 'Manage restaurant information.'
                    : 'Only the owner can modify these details.'}
                </p>

                <form onSubmit={save} className="mt-5 space-y-4">

                  {[
                    ['name', 'Restaurant name', 'text', 100],
                    ['address', 'Address', 'text', 250],
                    ['phone', 'Phone number', 'tel', 20],
                    ['email', 'Business email', 'email', 120],
                  ].map(([key, label, type, max]) => (
                    <label
                      key={key}
                      className="block text-sm font-medium"
                    >
                      {label}

                      <input
                        type={type}
                        value={form[key] ?? ''}
                        maxLength={max}
                        required={key === 'name'}
                        disabled={!owner || saving}
                        onChange={e => setForm(old => ({
                          ...old,
                          [key]: e.target.value,
                        }))}
                        className={`${control} mt-2 w-full disabled:bg-slate-100`}
                      />

                    </label>
                  ))}

                  <div className="text-sm">
                    Currency: {data.restaurant.currency}
                  </div>

                  {notice && (
                    <p className="text-sm text-green-700">
                      {notice}
                    </p>
                  )}

                  {saveError && (
                    <p role="alert" className="text-sm text-red-600">
                      {saveError}
                    </p>
                  )}

                  {owner && (
                    <button
                      type="submit"
                      disabled={saving}
                      className={primary}
                    >
                      {saving ? 'Saving...' : 'Save profile'}
                    </button>
                  )}

                </form>

              </section>

              <section className={panel}>

                <h2 className="font-semibold">
                  Your account
                </h2>

                <div className="mt-5 space-y-4">

                  {[
                    ['Name', data.account.full_name],
                    ['Email', data.account.email],
                    ['Access role', data.account.role],
                    ['Account ID', data.account.id],
                  ].map(([label, value]) => (
                    <div
                      key={label}
                      className="flex justify-between gap-3 border-b pb-3 text-sm"
                    >
                      <span className="text-slate-500">
                        {label}
                      </span>
                      <strong>{value}</strong>
                    </div>
                  ))}

                </div>

                <p className="mt-5 text-xs text-slate-500">
                  Your own account details are read-only here.
                </p>

              </section>

            </div>

            <AccountSecurity />
            {owner && <Team />}

            <section className={panel}>

              <h2 className="mb-4 font-semibold">
                Intended access permissions
              </h2>

              <div className="overflow-x-auto">

                <table className="w-full text-left text-sm">

                  <thead className="bg-slate-50">
                    <tr>
                      <th className="p-3">Permission</th>
                      <th className="p-3">Owner</th>
                      <th className="p-3">Manager</th>
                    </tr>
                  </thead>

                  <tbody>
                    {permissions.map(([label, a, b]) => (
                      <tr key={label} className="border-b">
                        <td className="p-3">{label}</td>
                        <td className="p-3 text-green-700">
                          {a ? 'Allowed' : 'Restricted'}
                        </td>
                        <td className="p-3">
                          {b ? 'Allowed' : 'Restricted'}
                        </td>
                      </tr>
                    ))}
                  </tbody>

                </table>

              </div>

            </section>

            <section className={panel}>

              <h2 className="font-semibold">
                Data platform configuration
              </h2>

              <div className="mt-4 grid gap-3 md:grid-cols-2">

                {Object.entries(data.configuration)
                  .map(([key, value]) => (
                    <div key={key}
                      className="rounded-lg border p-4"
                    >
                      <p className="text-xs text-slate-500">
                        {key.replaceAll('_', ' ')}
                      </p>

                      <p className="mt-2 font-medium">
                        {value}
                      </p>
                    </div>
                  ))}

              </div>

              <p className="mt-4 text-xs text-slate-500">
                Platform settings are descriptive and read-only.
                Database credentials and AWS secrets are never
                returned to the browser.
              </p>

            </section>

          </>
        )}

      </LoadState>

    </div>
  )
}
