import { useEffect, useMemo, useState } from 'react'
import {
  Truck,
  Weight,
  Clock,
  AlertTriangle,
  PlusCircle,
  Database,
  Filter,
} from 'lucide-react'
import {
  listRequisitions,
  listProjects,
  listMaterials,
  listArchivedMonthlySummaries,
  importSeed2569,
} from '../lib/api.js'
import { THAI_MONTHS_SHORT } from '../lib/thaiDate.js'

function formatNumber(val, digits = 2) {
  return Number(val || 0).toLocaleString('th-TH', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

export default function DashboardPage({ navigate }) {
  const [loading, setLoading] = useState(true)
  const [requisitions, setRequisitions] = useState([])
  const [projects, setProjects] = useState([])
  const [materials, setMaterials] = useState([])
  const [archivedSummaries, setArchivedSummaries] = useState([])
  const [importing, setImporting] = useState(false)

  const [yearBe, setYearBe] = useState('2569')
  const [monthFilter, setMonthFilter] = useState('all')
  const [projectFilter, setProjectFilter] = useState('all')
  const [typeFilter, setTypeFilter] = useState('all')

  const loadData = async () => {
    setLoading(true)
    try {
      const [reqs, projs, mats, arch] = await Promise.all([
        listRequisitions(),
        listProjects(),
        listMaterials(),
        listArchivedMonthlySummaries(),
      ])
      setRequisitions(reqs)
      setProjects(projs)
      setMaterials(mats)
      setArchivedSummaries(arch)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleQuickImportSeed = async () => {
    setImporting(true)
    try {
      await importSeed2569()
      await loadData()
    } finally {
      setImporting(false)
    }
  }

  const availableYears = useMemo(() => {
    const years = new Set(['2569'])
    for (const r of requisitions) {
      if (r.order_date) {
        const y = Number(String(r.order_date).slice(0, 4)) + 543
        if (!Number.isNaN(y)) years.add(String(y))
      }
    }
    for (const a of archivedSummaries) {
      if (a.year_be) years.add(String(a.year_be))
    }
    return Array.from(years).sort((a, b) => Number(b) - Number(a))
  }, [requisitions, archivedSummaries])

  const projectNames = useMemo(() => {
    const names = new Set(projects.map((p) => p.name))
    for (const r of requisitions) {
      if (r.project_name) names.add(r.project_name)
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'th'))
  }, [projects, requisitions])

  const stats = useMemo(() => {
    const targetYearBe = Number(yearBe)
    const targetMonth = monthFilter === 'all' ? null : Number(monthFilter)

    // 1. ยอดปัจจุบัน (ไม่นับ cancelled, revised และ hold_no_issue)
    let concreteM3 = 0
    let rebarKg = 0
    let pendingCount = 0

    const monthly = Array.from({ length: 12 }, (_, idx) => ({
      monthNo: idx + 1,
      label: THAI_MONTHS_SHORT[idx],
      concreteM3: 0,
      rebarKg: 0,
    }))

    const projectMap = new Map()
    const ensureProj = (name) => {
      const key = name || 'ไม่ระบุโครงการ'
      if (!projectMap.has(key)) {
        projectMap.set(key, {
          name: key,
          concreteM3: 0,
          rebarKg: 0,
          slipCount: 0,
        })
      }
      return projectMap.get(key)
    }

    for (const r of requisitions) {
      if (r.status === 'pending') {
        pendingCount += 1
      }
      if (r.status === 'cancelled' || r.status === 'revised') continue
      if (typeFilter !== 'all' && r.slip_type !== typeFilter) continue
      if (projectFilter !== 'all' && r.project_name !== projectFilter) continue

      const parts = String(r.order_date || '').split('-')
      const rYearBe = Number(parts[0]) + 543
      const rMonth = Number(parts[1])
      if (rYearBe !== targetYearBe) continue
      if (targetMonth !== null && rMonth !== targetMonth) continue

      const pRow = ensureProj(r.project_name)
      pRow.slipCount += 1

      const validItems = (r.items || []).filter((it) => it.fulfillment_type !== 'hold_no_issue')
      for (const item of validItems) {
        const qty = Number(item.quantity || 0)
        const weight = Number(item.weight_kg || 0)
        if (r.slip_type === 'concrete') {
          concreteM3 += qty
          pRow.concreteM3 += qty
          if (rMonth >= 1 && rMonth <= 12) {
            monthly[rMonth - 1].concreteM3 += qty
          }
        } else {
          rebarKg += weight
          pRow.rebarKg += weight
          if (rMonth >= 1 && rMonth <= 12) {
            monthly[rMonth - 1].rebarKg += weight
          }
        }
      }
    }

    // 2. รวมยอดปิดงวดสะสมจาก archived_monthly_summaries
    for (const arch of archivedSummaries) {
      if (Number(arch.year_be) !== targetYearBe) continue
      if (targetMonth !== null && Number(arch.month_no) !== targetMonth) continue
      if (projectFilter !== 'all' && arch.project_name !== projectFilter) continue
      if (typeFilter === 'concrete' && arch.category !== 'concrete') continue
      if (typeFilter === 'material' && arch.category === 'concrete') continue

      const pRow = ensureProj(arch.project_name)
      if (arch.category === 'concrete') {
        const qty = Number(arch.total_qty || 0)
        concreteM3 += qty
        pRow.concreteM3 += qty
        if (arch.month_no >= 1 && arch.month_no <= 12) {
          monthly[arch.month_no - 1].concreteM3 += qty
        }
      } else {
        const w = Number(arch.total_weight_kg || 0)
        rebarKg += w
        pRow.rebarKg += w
        if (arch.month_no >= 1 && arch.month_no <= 12) {
          monthly[arch.month_no - 1].rebarKg += w
        }
      }
    }

    const lowStockItems = materials.filter(
      (m) => m.track_stock && Number(m.current_stock || 0) <= Number(m.min_stock || 0),
    )

    const maxConcreteMonth = Math.max(1, ...monthly.map((m) => m.concreteM3))
    const maxRebarMonth = Math.max(1, ...monthly.map((m) => m.rebarKg))

    const projectRows = Array.from(projectMap.values()).sort(
      (a, b) => b.concreteM3 + b.rebarKg / 1000 - (a.concreteM3 + a.rebarKg / 1000),
    )

    return {
      concreteM3,
      rebarKg,
      pendingCount,
      lowStockCount: lowStockItems.length,
      monthly,
      maxConcreteMonth,
      maxRebarMonth,
      projectRows,
    }
  }, [requisitions, archivedSummaries, materials, yearBe, monthFilter, projectFilter, typeFilter])

  const isEmptyDatabase = !loading && requisitions.length === 0 && archivedSummaries.length === 0

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">แดชบอร์ดผู้บริหาร</h2>
          <p className="text-sm text-slate-500">
            สรุปยอดสั่งคอนกรีต น้ำหนักเหล็ก และสถานะคลังวัสดุแยกตามโครงการและรายเดือน
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/new-slip')}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-sm hover:bg-amber-400 transition cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" />
          สร้างใบขออนุมัติใหม่
        </button>
      </div>

      {/* Empty State Banner with 1-Click Seed Import */}
      {isEmptyDatabase && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <Database className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-semibold text-amber-950">ยังไม่มีข้อมูลใบเบิกในระบบ</h3>
              <p className="text-sm text-amber-800 mt-0.5">
                คุณสามารถนำเข้าข้อมูลใบเบิกปี 2569 (ปูนและวัสดุ) ตั้งต้นเข้าสู่ระบบได้ทันทีในคลิกเดียว
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={importing}
            onClick={handleQuickImportSeed}
            className="shrink-0 rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
          >
            {importing ? 'กำลังนำเข้า...' : 'นำเข้าข้อมูลปี 2569 ทันที'}
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
          <Filter className="w-3.5 h-3.5" />
          ตัวกรองรายงาน
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-slate-500 mb-1">ปี พ.ศ.</label>
            <select
              value={yearBe}
              onChange={(e) => setYearBe(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  พ.ศ. {y}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">เดือน</label>
            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="all">ทั้งปี (ทุกเดือน)</option>
              {THAI_MONTHS_SHORT.map((m, idx) => (
                <option key={m} value={String(idx + 1)}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">โครงการ / หน้างาน</label>
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="all">ทุกโครงการ</option>
              {projectNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">ประเภทใบเบิก</label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="all">ทั้งหมด</option>
              <option value="concrete">ใบสั่งคอนกรีต</option>
              <option value="material">ใบเบิกวัสดุ/เหล็ก</option>
            </select>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">ยอดคอนกรีตรวม</span>
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <Truck className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900">
            {formatNumber(stats.concreteM3, 2)}{' '}
            <span className="text-sm font-normal text-slate-500">ลบ.ม.</span>
          </div>
          <p className="text-xs text-slate-400 mt-1">ไม่รวมใบยกเลิก / แก้ไขทับ</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">น้ำหนักเหล็กรวม</span>
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Weight className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900">
            {formatNumber(stats.rebarKg, 1)}{' '}
            <span className="text-sm font-normal text-slate-500">กก.</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            ≈ {formatNumber(stats.rebarKg / 1000, 2)} ตัน
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/orders')}
          className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm text-left hover:border-amber-400 transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">รออนุมัติ</span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900">
            {stats.pendingCount}{' '}
            <span className="text-sm font-normal text-slate-500">ใบ</span>
          </div>
          <p className="text-xs text-amber-600 mt-1">คลิกเพื่อตรวจสอบและอนุมัติ →</p>
        </button>

        <button
          type="button"
          onClick={() => navigate('/stock')}
          className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm text-left hover:border-rose-400 transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">สต๊อกใกล้หมด</span>
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900">
            {stats.lowStockCount}{' '}
            <span className="text-sm font-normal text-slate-500">รายการ</span>
          </div>
          <p className="text-xs text-rose-600 mt-1">คลิกเพื่อดูคลังสต๊อก →</p>
        </button>
      </div>

      {/* Monthly Breakdown Chart + Project Summary Table */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Monthly Bar Chart */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-semibold text-slate-900">ยอดใช้งานรายเดือน (ปี พ.ศ. {yearBe})</h3>
              <p className="text-xs text-slate-500">เปรียบเทียบคอนกรีต (ลบ.ม.) และเหล็ก (กก.)</p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" /> ปูน (ลบ.ม.)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500" /> เหล็ก (กก.)
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            {stats.monthly.map((m) => {
              const concretePct = Math.round((m.concreteM3 / stats.maxConcreteMonth) * 100)
              const rebarPct = Math.round((m.rebarKg / stats.maxRebarMonth) * 100)
              return (
                <div key={m.monthNo} className="grid grid-cols-12 items-center gap-2 text-xs">
                  <div className="col-span-2 font-medium text-slate-600">{m.label}</div>
                  <div className="col-span-10 space-y-1">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-sky-500 rounded-full transition-all"
                          style={{ width: `${m.concreteM3 > 0 ? Math.max(4, concretePct) : 0}%` }}
                        />
                      </div>
                      <span className="w-16 text-right text-slate-600 tabular-nums">
                        {formatNumber(m.concreteM3, 1)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-indigo-500 rounded-full transition-all"
                          style={{ width: `${m.rebarKg > 0 ? Math.max(4, rebarPct) : 0}%` }}
                        />
                      </div>
                      <span className="w-16 text-right text-slate-600 tabular-nums">
                        {formatNumber(m.rebarKg, 0)}
                      </span>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Project Summary Table */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm overflow-hidden">
          <h3 className="font-semibold text-slate-900 mb-1">สรุปยอดตามโครงการ / หน้างาน</h3>
          <p className="text-xs text-slate-500 mb-4">รวมยอดออนไลน์ปัจจุบันและยอดปิดงวดสะสม</p>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-xs">
                  <th className="py-2.5 text-left font-semibold">โครงการ</th>
                  <th className="py-2.5 text-right font-semibold">ปูน (ลบ.ม.)</th>
                  <th className="py-2.5 text-right font-semibold">เหล็ก (กก.)</th>
                  <th className="py-2.5 text-right font-semibold">จำนวนใบ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats.projectRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      {loading ? 'กำลังโหลดข้อมูล...' : 'ไม่พบข้อมูลตามเงื่อนไขที่เลือก'}
                    </td>
                  </tr>
                ) : (
                  stats.projectRows.map((row) => (
                    <tr key={row.name} className="hover:bg-slate-50">
                      <td className="py-2.5 font-medium text-slate-800">{row.name}</td>
                      <td className="py-2.5 text-right tabular-nums text-sky-700 font-medium">
                        {formatNumber(row.concreteM3, 2)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-indigo-700 font-medium">
                        {formatNumber(row.rebarKg, 1)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-slate-600">
                        {row.slipCount}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
