import { Recovery, useAccountSession } from './pages/Account'
import { Navigate, Route, Routes } from 'react-router-dom'

import { useAuth } from './hooks/useAuth'

import ProtectedRoute from './routes/ProtectedRoute'
import DashboardLayout from './layouts/DashboardLayout'

import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Sales from './pages/Sales'
import Menu from './pages/Menu'
import Inventory from './pages/Inventory'
import Profitability from './pages/Profitability'
import Imports from './pages/Imports'
import Pipeline from './pages/Pipeline'
import Reports from './pages/Reports'
import Activity from './pages/Activity'
import Settings from './pages/Settings'

function OwnerRoute({ children }) {

  const { user } = useAuth()

  if (user?.role !== 'OWNER') {
    return <Navigate to="/dashboard" replace />
  }

  return children
}

export default function App() {
  useAccountSession()


  return (
    <Routes>
      <Route path="/forgot-password" element={<Recovery key="forgot" />} />
      <Route path="/reset-password" element={<Recovery key="reset" />} />

      <Route path="/login" element={<Login />} />

      <Route element={<ProtectedRoute />}>

        <Route element={<DashboardLayout />}>

          <Route
            path="/dashboard"
            element={<Dashboard />}
          />

          <Route path="/sales" element={<Sales />} />

          <Route
            path="/profitability"
            element={<Profitability />}
          />

          <Route path="/menu" element={<Menu />} />

          <Route
            path="/inventory"
            element={<Inventory key="inventory" />}
          />

          <Route
            path="/purchases"
            element={<Inventory key="purchases" />}
          />

          <Route
            path="/wastage"
            element={<Inventory key="wastage" />}
          />

          <Route path="/imports" element={<Imports />} />

          <Route path="/reports" element={<Reports />} />

          <Route path="/activity" element={<Activity />} />

          <Route path="/settings" element={<Settings />} />

          <Route
            path="/pipeline"
            element={
              <OwnerRoute>
                <Pipeline />
              </OwnerRoute>
            }
          />

        </Route>

      </Route>

      <Route
        path="/"
        element={<Navigate to="/dashboard" replace />}
      />

      <Route
        path="*"
        element={<Navigate to="/dashboard" replace />}
      />

    </Routes>
  )
}
