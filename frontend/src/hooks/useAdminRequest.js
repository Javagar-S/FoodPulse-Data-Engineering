import { useEffect, useState } from 'react'

export function useAdminRequest(key, load) {
  const [result, setResult] = useState(null)
  useEffect(() => {
    let active = true
    Promise.resolve().then(load).then(data => {
      if (active) setResult({ key, data, error: '' })
    }).catch(err => {
      if (active) setResult({
        key, data: null,
        error: err.response?.data?.error || err.response?.data?.message ||
          err.message || 'Unable to retrieve records',
      })
    })
    return () => { active = false }
  }, [key, load])
  const current = result?.key === key ? result : null
  return { data: current?.data ?? null, loading: !current, error: current?.error || '' }
}
