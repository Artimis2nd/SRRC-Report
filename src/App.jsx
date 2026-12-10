import { useEffect, useState } from 'react'
import Layout from './components/Layout.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import RequisitionFormPage from './pages/RequisitionFormPage.jsx'
import OrdersPage from './pages/OrdersPage.jsx'
import PrintSlipPage from './pages/PrintSlipPage.jsx'
import StockPage from './pages/StockPage.jsx'
import SteelStockPage from './pages/SteelStockPage.jsx'
import SettingsPage from './pages/SettingsPage.jsx'
import BackupPage from './pages/BackupPage.jsx'

function parseHashRoute() {
  const raw = window.location.hash.replace(/^#/, '') || '/'
  const [pathname, search = ''] = raw.split('?')
  const params = new URLSearchParams(search)
  return { pathname: pathname || '/', params }
}

function PlaceholderPage({ title, taskLabel }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center max-w-lg mx-auto mt-8">
      <h2 className="text-xl font-bold text-slate-800">{title}</h2>
      <p className="text-sm text-slate-500 mt-2">
        หน้าจอนี้อยู่ในแผนงาน {taskLabel} และจะพร้อมใช้งานในขั้นตอนถัดไป
      </p>
    </div>
  )
}

export default function App() {
  const [route, setRoute] = useState(parseHashRoute)

  useEffect(() => {
    const onHashChange = () => setRoute(parseHashRoute())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const navigate = (nextPath) => {
    window.location.hash = `#${nextPath}`
    setRoute(parseHashRoute())
  }

  const { pathname, params } = route

  if (pathname.startsWith('/print/')) {
    const slipId = pathname.slice('/print/'.length)
    return <PrintSlipPage slipId={slipId} navigate={navigate} />
  }

  const renderPage = () => {
    if (pathname === '/') {
      return <DashboardPage navigate={navigate} />
    }
    if (pathname === '/new-slip') {
      return (
        <RequisitionFormPage
          reviseFromId={params.get('revise')}
          navigate={navigate}
        />
      )
    }
    if (pathname.startsWith('/edit/')) {
      const editId = pathname.slice('/edit/'.length)
      return <RequisitionFormPage editId={editId} navigate={navigate} />
    }
    if (pathname === '/orders') {
      return <OrdersPage navigate={navigate} />
    }
    if (pathname === '/stock') {
      return <StockPage />
    }
    if (pathname === '/steel-stock') {
      return <SteelStockPage />
    }
    if (pathname === '/backup') {
      return <BackupPage navigate={navigate} />
    }
    if (pathname === '/settings') {
      return <SettingsPage />
    }
    return <DashboardPage navigate={navigate} />
  }

  return (
    <Layout currentPath={pathname} navigate={navigate}>
      {renderPage()}
    </Layout>
  )
}
