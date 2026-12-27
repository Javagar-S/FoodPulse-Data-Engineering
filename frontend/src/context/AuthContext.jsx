import { useEffect, useState } from 'react'
import { authApi } from '../api/auth'
import { AuthContext } from './auth-context'

function extractUser(response) {
  const user =
    response?.data?.user ??
    response?.data ??
    response?.user

  if (!user || typeof user !== 'object' || Array.isArray(user)) {
    throw new Error('Invalid user response')
  }

  return user
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true

    const initializeAuth = async () => {
      const token = sessionStorage.getItem('foodpulse_token')

      try {
        if (token) {
          const response = await authApi.getCurrentUser()

          if (active) {
            setUser(extractUser(response))
          }
        }
      } catch {
        sessionStorage.removeItem('foodpulse_token')

        if (active) {
          setUser(null)
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    initializeAuth()

    return () => {
      active = false
    }
  }, [])

  const login = async (email, password) => {
    const response = await authApi.login(email, password)

    const token =
      response?.data?.access_token ??
      response?.data?.token ??
      response?.access_token ??
      response?.token

    if (typeof token !== 'string' || !token) {
      throw new Error('Authentication token not received')
    }

    sessionStorage.setItem('foodpulse_token', token)

    try {
      const profile = await authApi.getCurrentUser()
      const currentUser = extractUser(profile)

      setUser(currentUser)

      return currentUser
    } catch (error) {
      sessionStorage.removeItem('foodpulse_token')
      setUser(null)
      throw error
    }
  }

  const logout = () => {
    sessionStorage.removeItem('foodpulse_token')
    setUser(null)
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        logout,
        isAuthenticated: Boolean(user),
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
