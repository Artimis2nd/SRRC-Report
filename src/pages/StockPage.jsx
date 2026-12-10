import { useEffect, useMemo, useState } from 'react'
import {
  Package,
  History,
  Calculator,
  Plus,
  ArrowUpDown,
  AlertTriangle,
  Search,
  X,
  Zap,
  FileSpreadsheet,
  CheckCircle2,
} from 'lucide-react'
import {
  listMaterials,
  listStockMovements,
  createMaterial,
  adjustStock,
  ensureDefaultRebarItems,
  batchAdjustRebarStock,
} from '../lib/api.js'
import { exportRebarStockExcel } from '../lib/steelExcel.js'
import {
  REBAR_WEIGHT_PER_METER,
  PLATE_FULL_SHEET_WEIGHT_KG,
  calcRebarWeightKg,
  calcPlateWeightKg,
} from '../lib/steelCalc.js'

const CATEGORY_LABELS = {
  concrete: 'คอนกรีต',
  rebar: 'เหล็กเส้น',
  steel_plate: 'เหล็กแผ่น/แบน',
  formwork: 'ไม้แบบ/อุปกรณ์แบบ',
  wire_mesh: 'ไวร์เมช',
  hardware: 'ฮาร์ดแวร์/สลัก',
  electrical_pipe: 'ท่อ/บ่อพักไฟฟ้า',
  other: 'อื่นๆ',
}

const MOVEMENT_LABELS = {
  in: { label: 'รับเข้า', cls: 'bg-emerald-100 text-emerald-800' },
  out: { label: 'เบิกออก', cls: 'bg-amber-100 text-amber-800' },
  adjust: { label: 'ปรับยอด', cls: 'bg-sky-100 text-sky-800' },
  return_cancel: { label: 'คืนจากยกเลิก/แก้', cls: 'bg-indigo-100 text-indigo-800' },
}

export default function StockPage() {
  const [tab, setTab] = useState('stock')
  const [loading, setLoading] = useState(true)
  const [materials, setMaterials] = useState([])
  const [movements, setMovements] = useState([])

  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [lowStockOnly, setLowStockOnly] = useState(false)

  // Modal ปรับยอด / รับเข้า
  const [adjustModal, setAdjustModal] = useState(null)
  const [adjustType, setAdjustType] = useState('in')
  const [adjustQty, setAdjustQty] = useState('')
  const [adjustNote, setAdjustNote] = useState('')

  // Modal เพิ่มสินค้าใหม่
  const [addModalOpen, setAddModalOpen] = useState(false)
  const [newMat, setNewMat] = useState({
    sku: '',
    name: '',
    category: 'rebar',
    unit: 'เส้น',
    current_stock: 0,
    min_stock: 10,
    weight_per_unit_kg: '',
  })

  // เครื่องคิดน้ำหนักเหล็ก
  const [rebarSize, setRebarSize] = useState('DB20')
  const [rebarLength, setRebarLength] = useState(10)
  const [rebarQty, setRebarQty] = useState(10)
  const [rebarExact, setRebarExact] = useState(false)

  const [plateThickness, setPlateThickness] = useState(6)
  const [plateWidth, setPlateWidth] = useState(1.2)
  const [plateLength, setPlateLength] = useState(2.4)
  const [plateQty, setPlateQty] = useState(1)

  // รับ/เบิกเหล็กเส้นด่วน (สไตล์ V.9)
  const todayIso = () => {
    const d = new Date()
    const pad = (n) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  }
  const [quickDate, setQuickDate] = useState(todayIso)
  const [quickRefNo, setQuickRefNo] = useState('')
  const [quickNote, setQuickNote] = useState('')
  const [quickRows, setQuickRows] = useState({})
  const [quickSaving, setQuickSaving] = useState(false)
  const [quickMessage, setQuickMessage] = useState(null)

  const loadData = async () => {
    setLoading(true)
    try {
      const [mats, movs] = await Promise.all([listMaterials(), listStockMovements()])
      setMaterials(mats)
      setMovements(movs)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const materialMap = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials])

  const rebarMaterials = useMemo(() => {
    return materials
      .filter((m) => m.category === 'rebar' && m.track_stock !== false)
      .sort((a, b) => {
        const da = Number(a.diameter_mm || 999)
        const db = Number(b.diameter_mm || 999)
        if (da !== db) return da - db
        const la = Number(a.length_m || 999)
        const lb = Number(b.length_m || 999)
        if (la !== lb) return la - lb
        return String(a.name || '').localeCompare(String(b.name || ''), 'th')
      })
  }, [materials])

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase()
    return materials.filter((m) => {
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false
      if (lowStockOnly && !(m.track_stock && Number(m.current_stock) <= Number(m.min_stock))) {
        return false
      }
      if (!q) return true
      return (
        String(m.name || '').toLowerCase().includes(q) ||
        String(m.sku || '').toLowerCase().includes(q)
      )
    })
  }, [materials, search, categoryFilter, lowStockOnly])

  const rebarResultKg = useMemo(
    () =>
      calcRebarWeightKg({
        size: rebarSize,
        lengthM: Number(rebarLength),
        quantity: Number(rebarQty),
        useExact: rebarExact,
      }),
    [rebarSize, rebarLength, rebarQty, rebarExact],
  )

  const plateResultKg = useMemo(
    () =>
      calcPlateWeightKg({
        thicknessMm: Number(plateThickness),
        widthM: Number(plateWidth),
        lengthM: Number(plateLength),
        quantity: Number(plateQty),
      }),
    [plateThickness, plateWidth, plateLength, plateQty],
  )

  const handleConfirmAdjust = async (e) => {
    e.preventDefault()
    if (!adjustModal) return
    const qty = Number(adjustQty)
    if (!Number.isFinite(qty) || qty < 0) return

    await adjustStock({
      materialId: adjustModal.id,
      movementType: adjustType,
      quantity: qty,
      note: adjustNote || (adjustType === 'in' ? 'รับสินค้าเข้าคลัง' : 'ปรับยอดสต๊อก'),
    })
    setAdjustModal(null)
    setAdjustQty('')
    setAdjustNote('')
    await loadData()
  }

  const handleAddMaterial = async (e) => {
    e.preventDefault()
    if (!newMat.name.trim()) return
    await createMaterial({
      ...newMat,
      weight_per_unit_kg: newMat.weight_per_unit_kg ? Number(newMat.weight_per_unit_kg) : null,
      track_stock: newMat.category !== 'concrete',
    })
    setAddModalOpen(false)
    setNewMat({
      sku: '',
      name: '',
      category: 'rebar',
      unit: 'เส้น',
      current_stock: 0,
      min_stock: 10,
      weight_per_unit_kg: '',
    })
    await loadData()
  }

  const handleEnsureDefaultRebar = async () => {
    setQuickMessage(null)
    try {
      const res = await ensureDefaultRebarItems()
      await loadData()
      setQuickMessage({
        type: 'ok',
        text:
          res.created > 0
            ? `เพิ่มเหล็กเส้นมาตรฐาน V.9 สำเร็จ ${res.created} รายการ`
            : 'มีเหล็กเส้นมาตรฐานครบทั้ง 10 ขนาดอยู่แล้ว',
      })
    } catch (err) {
      setQuickMessage({ type: 'err', text: `เติมรายการไม่สำเร็จ: ${err.message}` })
    }
  }

  const handleExportRebarExcel = () => {
    try {
      const filename = exportRebarStockExcel({ materials, movements })
      setQuickMessage({ type: 'ok', text: `ส่งออกไฟล์ ${filename} เรียบร้อยแล้ว` })
    } catch (err) {
      setQuickMessage({ type: 'err', text: `ส่งออก Excel ไม่สำเร็จ: ${err.message}` })
    }
  }

  const handleQuickInput = (matId, field, value) => {
    setQuickRows((prev) => {
      const cur = prev[matId] || { inQty: '', outQty: '' }
      const num = Number(value)
      if (field === 'inQty') {
        return {
          ...prev,
          [matId]: { inQty: value, outQty: num > 0 ? '' : cur.outQty },
        }
      }
      return {
        ...prev,
        [matId]: { outQty: value, inQty: num > 0 ? '' : cur.inQty },
      }
    })
  }

  const handleQuickKeyDown = (e, idx, col) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (col === 'in') {
      const outEl = document.querySelector(`[data-quick-out="${idx}"]`)
      if (outEl && !outEl.disabled) {
        outEl.focus()
        return
      }
    }
    const nextIn = document.querySelector(`[data-quick-in="${idx + 1}"]`)
    if (nextIn && !nextIn.disabled) nextIn.focus()
  }

  const handleSaveQuickRebar = async (e) => {
    e.preventDefault()
    setQuickMessage(null)
    const entries = []
    for (const mat of rebarMaterials) {
      const row = quickRows[mat.id]
      if (!row) continue
      const inNum = Number(row.inQty || 0)
      const outNum = Number(row.outQty || 0)
      if (inNum > 0) {
        entries.push({ materialId: mat.id, movementType: 'in', quantity: inNum })
      } else if (outNum > 0) {
        entries.push({ materialId: mat.id, movementType: 'out', quantity: outNum })
      }
    }

    if (entries.length === 0) {
      setQuickMessage({ type: 'err', text: 'กรุณากรอกจำนวนรับเข้า หรือ เบิกออก อย่างน้อย 1 รายการ' })
      return
    }

    setQuickSaving(true)
    try {
      const res = await batchAdjustRebarStock({
        date: quickDate,
        refNo: quickRefNo,
        note: quickNote,
        entries,
      })
      setQuickRows({})
      setQuickRefNo('')
      setQuickNote('')
      await loadData()
      setQuickMessage({
        type: 'ok',
        text: `บันทึกรับ/เบิกเหล็กชุด ${res.refNo} (${res.count} รายการ) เรียบร้อยแล้ว`,
      })
    } catch (err) {
      setQuickMessage({ type: 'err', text: `บันทึกไม่สำเร็จ: ${err.message}` })
    } finally {
      setQuickSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">คลังสต๊อก & เครื่องคิดน้ำหนักเหล็ก</h2>
          <p className="text-sm text-slate-500">
            ตรวจสอบยอดคงเหลือ รับสินค้าเข้า ปรับยอด ดูประวัติเคลื่อนไหว และคำนวณน้ำหนักเหล็ก
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportRebarExcel}
            className="inline-flex items-center gap-2 rounded-xl bg-purple-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-purple-700 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Export Excel เหล็ก (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-sm hover:bg-amber-400 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            เพิ่มรายการสินค้าใหม่
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex flex-wrap rounded-xl bg-slate-200/80 p-1 gap-1">
        {[
          { id: 'stock', label: 'ยอดสต๊อกคงเหลือ', icon: Package },
          { id: 'quick-rebar', label: 'รับ/เบิกเหล็กด่วน (V.9)', icon: Zap },
          { id: 'movements', label: 'ประวัติเคลื่อนไหว', icon: History },
          { id: 'calculator', label: 'เครื่องคิดน้ำหนักเหล็ก', icon: Calculator },
        ].map((t) => {
          const Icon = t.icon
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
                tab === t.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          )
        })}
      </div>

      {/* Tab 1: Stock Levels */}
      {tab === 'stock' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหาชื่อสินค้า หรือ SKU..."
                className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="all">ทุกหมวดหมู่</option>
              {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={lowStockOnly}
                onChange={(e) => setLowStockOnly(e.target.checked)}
                className="accent-rose-600 w-4 h-4"
              />
              <span>เฉพาะสต๊อกใกล้หมด</span>
            </label>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <th className="px-4 py-3 text-left font-semibold">รหัส (SKU)</th>
                    <th className="px-4 py-3 text-left font-semibold">ชื่อสินค้า / วัสดุ</th>
                    <th className="px-4 py-3 text-left font-semibold">หมวดหมู่</th>
                    <th className="px-4 py-3 text-right font-semibold">คงเหลือ</th>
                    <th className="px-4 py-3 text-right font-semibold">ขั้นต่ำ</th>
                    <th className="px-4 py-3 text-right font-semibold">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMaterials.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                        {loading ? 'กำลังโหลดข้อมูลสต๊อก...' : 'ไม่พบรายการสินค้า'}
                      </td>
                    </tr>
                  ) : (
                    filteredMaterials.map((mat) => {
                      const isLow =
                        mat.track_stock && Number(mat.current_stock) <= Number(mat.min_stock)
                      return (
                        <tr key={mat.id} className={isLow ? 'bg-rose-50/40' : 'hover:bg-slate-50'}>
                          <td className="px-4 py-3 text-xs text-slate-500 font-mono">
                            {mat.sku || '-'}
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-900">
                            <div className="flex items-center gap-2">
                              <span>{mat.name}</span>
                              {isLow && (
                                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-semibold">
                                  <AlertTriangle className="w-3 h-3" /> ใกล้หมด
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {CATEGORY_LABELS[mat.category] || mat.category}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">
                            {mat.track_stock ? (
                              <span className={isLow ? 'text-rose-700' : 'text-slate-900'}>
                                {mat.current_stock} {mat.unit}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">ไม่นับสต๊อก</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-500 tabular-nums">
                            {mat.track_stock ? `${mat.min_stock} ${mat.unit}` : '-'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {mat.track_stock && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustModal(mat)
                                  setAdjustType('in')
                                  setAdjustQty('')
                                  setAdjustNote('')
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                <ArrowUpDown className="w-3.5 h-3.5" />
                                รับเข้า / ปรับยอด
                              </button>
                            )}
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Stock Movements */}
      {tab === 'movements' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="px-4 py-3 text-left font-semibold">วัน-เวลา</th>
                  <th className="px-4 py-3 text-left font-semibold">สินค้า</th>
                  <th className="px-4 py-3 text-left font-semibold">ประเภท</th>
                  <th className="px-4 py-3 text-right font-semibold">จำนวน</th>
                  <th className="px-4 py-3 text-right font-semibold">คงเหลือหลังทำ</th>
                  <th className="px-4 py-3 text-left font-semibold">อ้างอิง / หมายเหตุ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                      ยังไม่มีประวัติเคลื่อนไหวสต๊อก
                    </td>
                  </tr>
                ) : (
                  movements.map((mov) => {
                    const mat = materialMap.get(mov.material_id)
                    const badge = MOVEMENT_LABELS[mov.movement_type] || MOVEMENT_LABELS.adjust
                    return (
                      <tr key={mov.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                          {new Date(mov.created_at).toLocaleString('th-TH')}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-800">
                          {mat?.name || mov.material_id}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-medium">
                          {mov.quantity} {mat?.unit || ''}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                          {mov.balance_after} {mat?.unit || ''}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {mov.reference_order_no ? `[${mov.reference_order_no}] ` : ''}
                          {mov.note || '-'}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 1.5: Quick Rebar Batch Entry (V.9 Style) */}
      {tab === 'quick-rebar' && (
        <div className="space-y-4">
          {quickMessage && (
            <div
              className={`rounded-xl px-4 py-3 text-sm font-medium flex items-center gap-2 ${
                quickMessage.type === 'ok'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-red-50 text-red-800 border border-red-200'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{quickMessage.text}</span>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  ⚡ บันทึก รับเข้า (+) / เบิกออก (-) เหล็กเส้นแบบด่วน (สไตล์ V.9)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  กรอกได้หลายขนาดในหน้าเดียว ล็อกกันกรอกรับและเบิกซ้อนกันในแถวเดียว กด Enter เพื่อเลื่อนช่อง
                </p>
              </div>
              <button
                type="button"
                onClick={handleEnsureDefaultRebar}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                เติมเหล็กมาตรฐาน 10 ขนาด (V.9)
              </button>
            </div>

            <form onSubmit={handleSaveQuickRebar} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">วันที่บันทึก</label>
                  <input
                    type="date"
                    value={quickDate}
                    onChange={(e) => setQuickDate(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    เลขที่ใบเบิก / รหัสงาน Precast <span className="text-slate-400">(เว้นว่างได้)</span>
                  </label>
                  <input
                    type="text"
                    value={quickRefNo}
                    onChange={(e) => setQuickRefNo(e.target.value)}
                    placeholder="เช่น PC-2026-015 หรือปล่อยว่างสร้างอัตโนมัติ"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    หมายเหตุ <span className="text-slate-400">(ไม่บังคับ)</span>
                  </label>
                  <input
                    type="text"
                    value={quickNote}
                    onChange={(e) => setQuickNote(e.target.value)}
                    placeholder="เช่น โครงการ / ชื่อผู้เบิก"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {rebarMaterials.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                  ยังไม่มีรายการเหล็กเส้นในคลัง — กดปุ่ม <strong>“เติมเหล็กมาตรฐาน 10 ขนาด (V.9)”</strong> ด้านบนเพื่อสร้างทันที
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-slate-600 text-xs">
                      <tr>
                        <th className="px-4 py-2.5 text-left">รายการเหล็กเส้น</th>
                        <th className="px-3 py-2.5 text-right">คงเหลือปัจจุบัน</th>
                        <th className="px-3 py-2.5 text-center text-emerald-700">รับเข้า (+)</th>
                        <th className="px-3 py-2.5 text-center text-rose-700">เบิกออก (-)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rebarMaterials.map((mat, idx) => {
                        const row = quickRows[mat.id] || { inQty: '', outQty: '' }
                        const inActive = Number(row.inQty) > 0
                        const outActive = Number(row.outQty) > 0
                        return (
                          <tr key={mat.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-2.5">
                              <div className="font-semibold text-slate-900">{mat.name}</div>
                              {mat.sku && (
                                <span className="inline-block text-[11px] font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded mt-0.5">
                                  {mat.sku}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right font-semibold text-slate-700 whitespace-nowrap">
                              {Number(mat.current_stock || 0).toLocaleString('th-TH')} {mat.unit}
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <input
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="any"
                                data-quick-in={idx}
                                value={row.inQty}
                                disabled={outActive}
                                onChange={(e) => handleQuickInput(mat.id, 'inQty', e.target.value)}
                                onKeyDown={(e) => handleQuickKeyDown(e, idx, 'in')}
                                placeholder="0"
                                className={`w-24 text-center rounded-lg border px-2 py-1.5 text-sm font-semibold ${
                                  inActive
                                    ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                                    : 'border-slate-300 bg-white disabled:bg-slate-100 disabled:text-slate-400'
                                }`}
                              />
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <input
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="any"
                                data-quick-out={idx}
                                value={row.outQty}
                                disabled={inActive}
                                onChange={(e) => handleQuickInput(mat.id, 'outQty', e.target.value)}
                                onKeyDown={(e) => handleQuickKeyDown(e, idx, 'out')}
                                placeholder="0"
                                className={`w-24 text-center rounded-lg border px-2 py-1.5 text-sm font-semibold ${
                                  outActive
                                    ? 'border-rose-500 bg-rose-50 text-rose-800'
                                    : 'border-slate-300 bg-white disabled:bg-slate-100 disabled:text-slate-400'
                                }`}
                              />
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={quickSaving || rebarMaterials.length === 0}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  {quickSaving ? 'กำลังบันทึก...' : '💾 บันทึกรับ/เบิกเหล็กชุดนี้'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickRows({})
                    setQuickMessage(null)
                  }}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  ล้างช่องกรอก
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Tab 3: Steel Weight Calculator */}
      {tab === 'calculator' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Rebar Calculator */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h3 className="font-semibold text-slate-900 border-b border-slate-100 pb-2">
              คำนวณน้ำหนักเหล็กเส้น (สูตร Excel มาตรฐาน)
            </h3>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">ขนาดเหล็ก</label>
                <select
                  value={rebarSize}
                  onChange={(e) => setRebarSize(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {Object.keys(REBAR_WEIGHT_PER_METER).map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">ความยาว (ม.)</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={rebarLength}
                  onChange={(e) => setRebarLength(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">จำนวน (เส้น)</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={rebarQty}
                  onChange={(e) => setRebarQty(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={rebarExact}
                onChange={(e) => setRebarExact(e.target.checked)}
                className="accent-amber-600"
              />
              <span>ใช้ตารางละเอียด 3 ตำแหน่ง (เช่น DB20 = 2.466 กก./ม.)</span>
            </label>

            <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-4 flex items-center justify-between">
              <span className="text-sm font-medium text-indigo-900">น้ำหนักรวม:</span>
              <div className="text-right">
                <div className="text-2xl font-bold text-indigo-700">
                  {rebarResultKg.toLocaleString('th-TH', { maximumFractionDigits: 2 })} กก.
                </div>
                <div className="text-xs text-indigo-500">
                  ({(rebarResultKg / 1000).toFixed(3)} ตัน)
                </div>
              </div>
            </div>
          </div>

          {/* Plate Calculator */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h3 className="font-semibold text-slate-900 border-b border-slate-100 pb-2">
              คำนวณน้ำหนักเหล็กแผ่น (มาตรฐาน 1.2 x 2.4 ม.)
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">ความหนา (มม.)</label>
                <select
                  value={plateThickness}
                  onChange={(e) => setPlateThickness(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {Object.keys(PLATE_FULL_SHEET_WEIGHT_KG).map((t) => (
                    <option key={t} value={t}>
                      {t} มม.
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">กว้าง (ม.)</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={plateWidth}
                  onChange={(e) => setPlateWidth(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">ยาว (ม.)</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={plateLength}
                  onChange={(e) => setPlateLength(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">จำนวน (แผ่น)</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={plateQty}
                  onChange={(e) => setPlateQty(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="rounded-xl bg-amber-50 border border-amber-100 p-4 flex items-center justify-between">
              <span className="text-sm font-medium text-amber-900">น้ำหนักรวม:</span>
              <div className="text-right">
                <div className="text-2xl font-bold text-amber-700">
                  {plateResultKg.toLocaleString('th-TH', { maximumFractionDigits: 2 })} กก.
                </div>
                <div className="text-xs text-amber-600">
                  ({(plateResultKg / 1000).toFixed(3)} ตัน)
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Adjust Stock */}
      {adjustModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmAdjust}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="font-semibold text-slate-900">
                รับเข้า / ปรับยอด: {adjustModal.name}
              </h3>
              <button
                type="button"
                onClick={() => setAdjustModal(null)}
                className="p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-slate-500">
              คงเหลือปัจจุบัน: <strong className="text-slate-900">{adjustModal.current_stock} {adjustModal.unit}</strong>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAdjustType('in')}
                className={`py-2 rounded-lg text-sm font-medium border ${
                  adjustType === 'in'
                    ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                รับสินค้าเข้า (+)
              </button>
              <button
                type="button"
                onClick={() => setAdjustType('adjust')}
                className={`py-2 rounded-lg text-sm font-medium border ${
                  adjustType === 'adjust'
                    ? 'bg-sky-50 border-sky-500 text-sky-800'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                ตั้งยอดคงเหลือใหม่ (=)
              </button>
            </div>

            <div>
              <label className="block text-xs text-slate-600 mb-1">
                {adjustType === 'in' ? `จำนวนที่รับเข้า (${adjustModal.unit})` : `ยอดคงเหลือใหม่ (${adjustModal.unit})`}
              </label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={adjustQty}
                onChange={(e) => setAdjustQty(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-600 mb-1">หมายเหตุ</label>
              <input
                type="text"
                value={adjustNote}
                onChange={(e) => setAdjustNote(e.target.value)}
                placeholder="เช่น ซื้อเพิ่มเข้าคลัง / ตรวจนับสต๊อก"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjustModal(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm text-slate-600"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="rounded-xl bg-amber-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400"
              >
                บันทึก
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Add Material */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddMaterial}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="font-semibold text-slate-900">เพิ่มรายการสินค้าใหม่</h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">รหัสสินค้า (SKU)</label>
                <input
                  type="text"
                  value={newMat.sku}
                  onChange={(e) => setNewMat({ ...newMat, sku: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">หมวดหมู่</label>
                <select
                  value={newMat.category}
                  onChange={(e) => setNewMat({ ...newMat, category: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-600 mb-1">ชื่อสินค้า *</label>
              <input
                type="text"
                required
                value={newMat.name}
                onChange={(e) => setNewMat({ ...newMat, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">หน่วย</label>
                <input
                  type="text"
                  value={newMat.unit}
                  onChange={(e) => setNewMat({ ...newMat, unit: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">สต๊อกเริ่มต้น</label>
                <input
                  type="number"
                  step="any"
                  value={newMat.current_stock}
                  onChange={(e) => setNewMat({ ...newMat, current_stock: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">จุดเตือนขั้นต่ำ</label>
                <input
                  type="number"
                  step="any"
                  value={newMat.min_stock}
                  onChange={(e) => setNewMat({ ...newMat, min_stock: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-600 mb-1">น้ำหนักต่อหน่วย (กก.) (ถ้ามี)</label>
              <input
                type="number"
                step="any"
                value={newMat.weight_per_unit_kg}
                onChange={(e) => setNewMat({ ...newMat, weight_per_unit_kg: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm text-slate-600"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="rounded-xl bg-amber-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400"
              >
                เพิ่มสินค้า
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
