import { useState } from 'react'
import {
  LayoutDashboard,
  FilePlus2,
  ClipboardList,
  Package,
  Layers,
  Archive,
  Settings,
  Menu,
  X,
  Cloud,
  HardDrive,
} from 'lucide-react'
import { isCloudMode } from '../lib/api.js'

const NAV_ITEMS = [
  { path: '/', label: 'แดชบอร์ดผู้บริหาร', icon: LayoutDashboard },
  { path: '/new-slip', label: 'สร้างใบขออนุมัติ', icon: FilePlus2 },
  { path: '/orders', label: 'ทะเบียนใบเบิก', icon: ClipboardList },
  { path: '/stock', label: 'คลังสต๊อก & คำนวณเหล็ก', icon: Package },
  { path: '/steel-stock', label: 'สต๊อกเหล็กโรงหล่อ (V.9)', icon: Layers },
  { path: '/backup', label: 'ศูนย์ Backup & ปิดงวด', icon: Archive },
  { path: '/settings', label: 'ตั้งค่า & นำเข้าข้อมูล', icon: Settings },
]

export default function Layout({ currentPath, navigate, children }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const cloud = isCloudMode()

  const handleNav = (path) => {
    setMobileMenuOpen(false)
    navigate(path)
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50 text-slate-900">
      {/* Mobile Header */}
      <header className="no-print md:hidden flex items-center justify-between bg-slate-900 text-white px-4 py-3 sticky top-0 z-30 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="font-bold text-lg tracking-tight text-amber-400">SRRC</span>
          <span className="text-sm text-slate-300">Report</span>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${
              cloud ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
            }`}
          >
            {cloud ? <Cloud className="w-3 h-3" /> : <HardDrive className="w-3 h-3" />}
            {cloud ? 'Cloud' : 'Local'}
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="p-1.5 rounded-lg hover:bg-slate-800"
            aria-label="เปิดเมนู"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print md:hidden fixed inset-0 top-[52px] z-20 bg-slate-900/95 text-white p-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = currentPath === item.path
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => handleNav(item.path)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-left text-sm font-medium transition ${
                  active
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-200 hover:bg-slate-800'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span>{item.label}</span>
              </button>
            )
          })}
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="no-print hidden md:flex md:flex-col md:w-64 md:shrink-0 bg-slate-900 text-white min-h-screen sticky top-0">
        <div className="p-5 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-amber-500 text-slate-950 font-bold flex items-center justify-center text-sm">
              SR
            </div>
            <div>
              <h1 className="font-bold text-base leading-tight">SRRC Report</h1>
              <p className="text-xs text-slate-400">ใบเบิกวัสดุ คอนกรีต & สต๊อก</p>
            </div>
          </div>

          <div className="mt-3">
            <span
              className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-medium ${
                cloud
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
              }`}
            >
              {cloud ? <Cloud className="w-3.5 h-3.5" /> : <HardDrive className="w-3.5 h-3.5" />}
              {cloud ? 'Cloud Mode (Supabase)' : 'Local Mode (ออฟไลน์)'}
            </span>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = currentPath === item.path
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => handleNav(item.path)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-left text-sm font-medium transition cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-slate-950 font-semibold shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 text-xs text-slate-400">
          ระบบจัดการใบขออนุมัติสินค้าเข้าหน้างาน
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-4 md:p-6 lg:p-8">{children}</main>
    </div>
  )
}
