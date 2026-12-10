import { useEffect, useMemo, useState } from 'react'
import {
  BarChart3,
  PlusCircle,
  History,
  Settings,
  FileSpreadsheet,
  Plus,
  Pencil,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Search,
} from 'lucide-react'
import {
  listMaterials,
  listStockMovements,
  createMaterial,
  ensureDefaultRebarItems,
  batchAdjustRebarStock,
  deleteRebarBatch,
  replaceRebarBatch,
  batchUpdateRebarConfig,
} from '../lib/api.js'
import { exportRebarStockExcel } from '../lib/steelExcel.js'

function todayIso() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function formatThaiDate(iso) {
  if (!iso) return '-'
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[3]}/${m[2]}/${m[1]}`
  const d = new Date(iso)
  if (!Number.isNaN(d.getTime())) {
    return d.toLocaleDateString('th-TH', { day: '2-digit', month: '2-digit', year: 'numeric' })
  }
  return String(iso)
}

function formatNum(n) {
  const num = Number(n || 0)
  return Number.isInteger(num)
    ? num.toLocaleString('th-TH')
    : num.toLocaleString('th-TH', { maximumFractionDigits: 2 })
}

function extractDateFromNote(note, fallbackIso) {
  const m = String(note || '').match(/\[(\d{4}-\d{2}-\d{2})\]/)
  if (m) return m[1]
  if (fallbackIso && String(fallbackIso).length >= 10) return String(fallbackIso).slice(0, 10)
  return todayIso()
}

function stripDateTag(note) {
  return String(note || '')
    .replace(/^\[\d{4}-\d{2}-\d{2}\]\s*/, '')
    .trim()
}

export default function SteelStockPage() {
  const [tab, setTab] = useState('dashboard')
  const [loading, setLoading] = useState(true)
  const [materials, setMaterials] = useState([])
  const [movements, setMovements] = useState([])
  const [banner, setBanner] = useState(null)

  // แท็บ 2: บันทึก / แก้ไข
  const [editRefNo, setEditRefNo] = useState(null)
  const [entryDate, setEntryDate] = useState(todayIso)
  const [entryRefNo, setEntryRefNo] = useState('')
  const [entryNote, setEntryNote] = useState('')
  const [entryRows, setEntryRows] = useState({})
  const [savingEntry, setSavingEntry] = useState(false)

  // แท็บ 3: ประวัติ
  const [historySearch, setHistorySearch] = useState('')
  const [sortDesc, setSortDesc] = useState(true)

  // แท็บ 4: ตั้งค่าสต๊อกเริ่มต้น
  const [configRows, setConfigRows] = useState({})
  const [savingConfig, setSavingConfig] = useState(false)
  const [newSize, setNewSize] = useState('')
  const [newLengthCm, setNewLengthCm] = useState('1200')
  const [newCode, setNewCode] = useState('')

  const showNotice = (type, text) => {
    setBanner({ type, text })
  }

  const loadData = async () => {
    setLoading(true)
    try {
      const [mats, movs] = await Promise.all([listMaterials(), listStockMovements()])
      setMaterials(mats)
      setMovements(movs)
      const cfg = {}
      for (const m of mats) {
        if (m.category === 'rebar') {
          cfg[m.id] = {
            current_stock: String(m.current_stock ?? 0),
            min_stock: String(m.min_stock ?? 0),
          }
        }
      }
      setConfigRows(cfg)
    } catch (err) {
      showNotice('err', `โหลดข้อมูลไม่สำเร็จ: ${err.message}`)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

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

  const rebarIdSet = useMemo(() => new Set(rebarMaterials.map((m) => m.id)), [rebarMaterials])

  const rebarMovements = useMemo(
    () => movements.filter((mv) => rebarIdSet.has(mv.material_id)),
    [movements, rebarIdSet],
  )

  // สรุปยอดรับเข้า/เบิกออกต่อรายการ + KPI 3 ใบ
  const summaryRows = useMemo(() => {
    const inMap = new Map()
    const outMap = new Map()
    for (const mv of rebarMovements) {
      const q = Math.abs(Number(mv.quantity || 0))
      if (mv.movement_type === 'in' || mv.movement_type === 'return_cancel') {
        inMap.set(mv.material_id, (inMap.get(mv.material_id) || 0) + q)
      } else if (mv.movement_type === 'out') {
        outMap.set(mv.material_id, (outMap.get(mv.material_id) || 0) + q)
      }
    }
    return rebarMaterials.map((m) => {
      const current_qty = Number(m.current_stock || 0)
      const min_qty = Number(m.min_stock || 0)
      return {
        ...m,
        total_in: inMap.get(m.id) || 0,
        total_out: outMap.get(m.id) || 0,
        current_qty,
        min_qty,
      }
    })
  }, [rebarMaterials, rebarMovements])

  const kpi = useMemo(() => {
    let totalBars = 0
    let lowCount = 0
    for (const r of summaryRows) {
      totalBars += r.current_qty
      if (r.current_qty < 0 || (r.min_qty > 0 && r.current_qty <= r.min_qty)) {
        lowCount += 1
      }
    }
    return { count: summaryRows.length, totalBars, lowCount }
  }, [summaryRows])

  // จัดกลุ่มประวัติเป็นชุดตาม reference_order_no
  const historyGroups = useMemo(() => {
    const map = new Map()
    for (const mv of rebarMovements) {
      const ref = String(mv.reference_order_no || '').trim()
      if (!ref) continue
      if (!map.has(ref)) {
        map.set(ref, {
          ref_no: ref,
          date: extractDateFromNote(mv.note, mv.created_at),
          note: stripDateTag(mv.note),
          item_count: 0,
          total_in: 0,
          total_out: 0,
          rows: [],
        })
      }
      const g = map.get(ref)
      g.item_count += 1
      g.rows.push(mv)
      const q = Math.abs(Number(mv.quantity || 0))
      if (mv.movement_type === 'in') g.total_in += q
      else if (mv.movement_type === 'out') g.total_out += q
    }

    const kw = historySearch.trim().toLowerCase()
    const list = Array.from(map.values()).filter((g) => {
      if (!kw) return true
      return (
        g.ref_no.toLowerCase().includes(kw) ||
        formatThaiDate(g.date).includes(kw) ||
        (g.note || '').toLowerCase().includes(kw)
      )
    })

    list.sort((a, b) => {
      if (a.date !== b.date) {
        return sortDesc ? (a.date < b.date ? 1 : -1) : a.date > b.date ? 1 : -1
      }
      return sortDesc ? b.ref_no.localeCompare(a.ref_no) : a.ref_no.localeCompare(b.ref_no)
    })
    return list
  }, [rebarMovements, historySearch, sortDesc])

  // --- Actions ---
  const openNewEntry = () => {
    setEditRefNo(null)
    setEntryDate(todayIso())
    setEntryRefNo('')
    setEntryNote('')
    setEntryRows({})
    setBanner(null)
    setTab('entry')
  }

  const openEditGroup = (group) => {
    const rowsMap = {}
    for (const mv of group.rows) {
      const q = String(Math.abs(Number(mv.quantity || 0)))
      if (mv.movement_type === 'in') rowsMap[mv.material_id] = { inQty: q, outQty: '' }
      else if (mv.movement_type === 'out') rowsMap[mv.material_id] = { inQty: '', outQty: q }
    }
    setEditRefNo(group.ref_no)
    setEntryDate(group.date || todayIso())
    setEntryRefNo(group.ref_no)
    setEntryNote(group.note || '')
    setEntryRows(rowsMap)
    setBanner(null)
    setTab('entry')
  }

  const handleEntryInput = (matId, field, value) => {
    setEntryRows((prev) => {
      const cur = prev[matId] || { inQty: '', outQty: '' }
      const num = Number(value)
      if (field === 'inQty') {
        return { ...prev, [matId]: { inQty: value, outQty: num > 0 ? '' : cur.outQty } }
      }
      return { ...prev, [matId]: { outQty: value, inQty: num > 0 ? '' : cur.inQty } }
    })
  }

  const handleEntryKeyDown = (e, idx, col) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (col === 'in') {
      const outEl = document.querySelector(`[data-steel-out="${idx}"]`)
      if (outEl && !outEl.disabled) {
        outEl.focus()
        return
      }
    }
    const nextIn = document.querySelector(`[data-steel-in="${idx + 1}"]`)
    if (nextIn && !nextIn.disabled) nextIn.focus()
  }

  const handleSaveEntry = async (e) => {
    e.preventDefault()
    setBanner(null)
    const entries = []
    for (const mat of rebarMaterials) {
      const r = entryRows[mat.id]
      if (!r) continue
      const vi = Number(r.inQty || 0)
      const vo = Number(r.outQty || 0)
      if (vi > 0) entries.push({ materialId: mat.id, movementType: 'in', quantity: vi })
      else if (vo > 0) entries.push({ materialId: mat.id, movementType: 'out', quantity: vo })
    }
    if (entries.length === 0) {
      showNotice('err', 'กรุณากรอกจำนวนรับเข้า หรือ เบิกออก อย่างน้อย 1 รายการ')
      return
    }

    setSavingEntry(true)
    try {
      let res
      if (editRefNo) {
        res = await replaceRebarBatch({
          oldRefNo: editRefNo,
          date: entryDate,
          refNo: entryRefNo,
          note: entryNote,
          entries,
        })
      } else {
        res = await batchAdjustRebarStock({
          date: entryDate,
          refNo: entryRefNo,
          note: entryNote,
          entries,
        })
      }
      setEditRefNo(null)
      setEntryRows({})
      setEntryRefNo('')
      setEntryNote('')
      await loadData()
      setTab('dashboard')
      showNotice('ok', `บันทึกรายการ ${res.refNo} (${res.count} รายการ) เรียบร้อยแล้ว`)
    } catch (err) {
      showNotice('err', `บันทึกไม่สำเร็จ: ${err.message}`)
    } finally {
      setSavingEntry(false)
    }
  }

  const handleDeleteGroup = async (refNo) => {
    if (!window.confirm(`ยืนยันการลบรายการ #${refNo} ทั้งชุด และย้อนคืนยอดสต๊อกใช่หรือไม่?`)) return
    setBanner(null)
    try {
      await deleteRebarBatch(refNo)
      await loadData()
      showNotice('ok', `ลบรายการ #${refNo} และปรับยอดสต๊อกคืนเรียบร้อยแล้ว`)
    } catch (err) {
      showNotice('err', `ลบไม่สำเร็จ: ${err.message}`)
    }
  }

  const handleEnsureDefault = async () => {
    setBanner(null)
    try {
      const res = await ensureDefaultRebarItems()
      await loadData()
      showNotice(
        'ok',
        res.created > 0
          ? `เติมเหล็กเส้นมาตรฐาน V.9 สำเร็จ ${res.created} รายการ`
          : 'มีเหล็กเส้นมาตรฐานครบทั้ง 10 ขนาดอยู่แล้ว',
      )
    } catch (err) {
      showNotice('err', `เติมรายการไม่สำเร็จ: ${err.message}`)
    }
  }

  const handleExportExcel = () => {
    try {
      const fn = exportRebarStockExcel({ materials, movements })
      showNotice('ok', `ส่งออกไฟล์ ${fn} เรียบร้อยแล้ว`)
    } catch (err) {
      showNotice('err', `ส่งออก Excel ไม่สำเร็จ: ${err.message}`)
    }
  }

  const handleSaveConfig = async () => {
    setSavingConfig(true)
    setBanner(null)
    try {
      const updates = rebarMaterials.map((m) => ({
        id: m.id,
        current_stock: Number(configRows[m.id]?.current_stock || 0),
        min_stock: Number(configRows[m.id]?.min_stock || 0),
      }))
      await batchUpdateRebarConfig(updates)
      await loadData()
      showNotice('ok', 'บันทึกสต๊อกเริ่มต้นและจุดแจ้งเตือนเรียบร้อยแล้ว')
    } catch (err) {
      showNotice('err', `บันทึกไม่สำเร็จ: ${err.message}`)
    } finally {
      setSavingConfig(false)
    }
  }

  const handleAddRebarItem = async (e) => {
    e.preventDefault()
    const cleanSize = newSize.trim()
    const lenCm = parseInt(newLengthCm, 10)
    if (!cleanSize || Number.isNaN(lenCm) || lenCm <= 0) {
      showNotice('err', 'กรุณากรอกขนาดและความยาวให้ถูกต้อง')
      return
    }
    const lenM = Number((lenCm / 100).toFixed(2))
    const diamMatch = cleanSize.match(/(\d+(?:\.\d+)?)/)
    const diam = diamMatch ? Number(diamMatch[1]) : null
    const sku = (newCode.trim() || `DB${diam || cleanSize}-${lenCm}`).toUpperCase()
    try {
      await createMaterial({
        sku,
        name: `เหล็กเส้น ${cleanSize} (ยาว ${lenM} ม.)`,
        category: 'rebar',
        unit: 'เส้น',
        diameter_mm: diam,
        length_m: lenM,
        track_stock: true,
        current_stock: 0,
        min_stock: 10,
      })
      setNewSize('')
      setNewCode('')
      await loadData()
      showNotice('ok', `เพิ่มรายการเหล็ก ${sku} เรียบร้อยแล้ว`)
    } catch (err) {
      showNotice('err', `เพิ่มรายการไม่สำเร็จ: ${err.message}`)
    }
  }

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">สต๊อกเหล็กโรงหล่อ SRRC (V.9)</h2>
          <p className="text-sm text-slate-500">
            ระบบควบคุมรับ–เบิกเหล็กเส้น ใช้ฐานข้อมูลเดียวกับ SRRC Report (รองรับเชื่อมงาน Precast)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            รีเฟรช
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-purple-700 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Export Excel (.xlsx)
          </button>
        </div>
      </div>

      {/* 4 Tabs (เหมือน SRRC-Steel-Stock) */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200 pb-0">
        {[
          { id: 'dashboard', label: 'ยอดคงเหลือ', icon: BarChart3 },
          { id: 'entry', label: editRefNo ? `แก้ไข #${editRefNo}` : 'บันทึกรับ/เบิก', icon: PlusCircle },
          { id: 'history', label: 'ประวัติ', icon: History },
          { id: 'settings', label: 'ตั้งค่าสต๊อกเริ่มต้น', icon: Settings },
        ].map((t) => {
          const Icon = t.icon
          const active = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                if (t.id === 'entry' && tab !== 'entry') openNewEntry()
                else setTab(t.id)
              }}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition cursor-pointer ${
                active
                  ? 'border-blue-600 text-blue-600 bg-blue-50/40 rounded-t-lg'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          )
        })}
      </div>

      {/* Banner notification */}
      {banner && (
        <div
          className={`rounded-xl px-4 py-3 text-sm font-medium flex items-center gap-2 ${
            banner.type === 'ok'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          {banner.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* ========== TAB 1: DASHBOARD (KPI 3 ใบ + ตารางยอดคงเหลือ) ========== */}
      {tab === 'dashboard' && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-xs text-slate-500 mb-1">รายการเหล็กทั้งหมด</div>
              <div className="text-2xl font-bold text-slate-900">{formatNum(kpi.count)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-xs text-slate-500 mb-1">ยอดคงเหลือรวม (เส้น)</div>
              <div className="text-2xl font-bold text-blue-600">{formatNum(kpi.totalBars)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-xs text-slate-500 mb-1">ใกล้หมด / ติดลบ</div>
              <div className="text-2xl font-bold text-amber-600">{formatNum(kpi.lowCount)}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900">ยอดสต๊อกเหล็กคงเหลือปัจจุบัน</h3>
            <div className="flex flex-wrap gap-2">
              {rebarMaterials.length < 10 && (
                <button
                  type="button"
                  onClick={handleEnsureDefault}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  เติมเหล็กมาตรฐาน 10 ขนาด
                </button>
              )}
              <button
                type="button"
                onClick={openNewEntry}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                บันทึก รับ/เบิก ใหม่
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-500 text-xs">
                  <tr>
                    <th className="px-4 py-3 text-left">รหัส</th>
                    <th className="px-4 py-3 text-left">รายการเหล็ก</th>
                    <th className="px-4 py-3 text-right">ความยาว (ซม.)</th>
                    <th className="px-4 py-3 text-right hidden sm:table-cell">รับเข้า</th>
                    <th className="px-4 py-3 text-right hidden sm:table-cell">เบิกออก</th>
                    <th className="px-4 py-3 text-right">คงเหลือจริง (เส้น)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        กำลังโหลดข้อมูล...
                      </td>
                    </tr>
                  ) : summaryRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        ยังไม่มีรายการเหล็กเส้น — กดปุ่ม <strong>“เติมเหล็กมาตรฐาน 10 ขนาด”</strong> ด้านบนเพื่อเริ่มต้นทันที
                      </td>
                    </tr>
                  ) : (
                    summaryRows.map((r) => {
                      const isNeg = r.current_qty < 0
                      const isLow = !isNeg && r.min_qty > 0 && r.current_qty <= r.min_qty
                      const badgeCls = isNeg
                        ? 'bg-red-100 text-red-700'
                        : isLow
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-blue-50 text-blue-700'
                      return (
                        <tr key={r.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-mono">
                              {r.sku || '-'}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900">{r.name}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                            {r.length_m ? formatNum(Math.round(Number(r.length_m) * 100)) : '-'}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-semibold text-emerald-600 hidden sm:table-cell">
                            +{formatNum(r.total_in)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-semibold text-rose-600 hidden sm:table-cell">
                            -{formatNum(r.total_out)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span
                              className={`inline-block min-w-[58px] text-center px-2.5 py-1 rounded-lg font-bold text-sm tabular-nums ${badgeCls}`}
                            >
                              {formatNum(r.current_qty)}
                            </span>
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

      {/* ========== TAB 2: ENTRY / EDIT ========== */}
      {tab === 'entry' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">
              {editRefNo ? `📝 แก้ไขรายการ #${editRefNo}` : '📝 บันทึก รับ/เบิก ใหม่'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setEditRefNo(null)
                setTab('dashboard')
              }}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              ยกเลิก
            </button>
          </div>

          <form
            onSubmit={handleSaveEntry}
            className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">วันที่บันทึก</label>
                <input
                  type="date"
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  เลขที่ใบเบิก / รหัสงาน Precast <span className="font-normal text-slate-400">(เว้นว่างได้)</span>
                </label>
                <input
                  type="text"
                  value={entryRefNo}
                  onChange={(e) => setEntryRefNo(e.target.value)}
                  placeholder="เช่น PC-2026-015 หรือ ใบเบิก #12"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  หมายเหตุ <span className="font-normal text-slate-400">(ไม่บังคับ)</span>
                </label>
                <input
                  type="text"
                  value={entryNote}
                  onChange={(e) => setEntryNote(e.target.value)}
                  placeholder="ระบุรายละเอียดเพิ่มเติม เช่น โครงการ/ผู้เบิก"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600">
              กรอกเฉพาะช่อง <strong>รับเข้า (+)</strong> หรือ <strong>เบิกออก (-)</strong> ในแต่ละแถว (กด Enter เพื่อเลื่อนช่องถัดไป)
            </div>

            {rebarMaterials.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                ยังไม่มีรายการเหล็กเส้น —{' '}
                <button
                  type="button"
                  onClick={handleEnsureDefault}
                  className="text-blue-600 underline font-semibold cursor-pointer"
                >
                  คลิกเติมเหล็กมาตรฐาน 10 ขนาด
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 text-left">รายการเหล็ก</th>
                      <th className="px-3 py-2.5 text-center text-emerald-700">รับเข้า (+)</th>
                      <th className="px-3 py-2.5 text-center text-rose-700">เบิกออก (-)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rebarMaterials.map((mat, idx) => {
                      const r = entryRows[mat.id] || { inQty: '', outQty: '' }
                      const inActive = Number(r.inQty) > 0
                      const outActive = Number(r.outQty) > 0
                      return (
                        <tr key={mat.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-slate-900">{mat.name}</div>
                            <div className="text-xs text-slate-500">
                              <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded mr-2">
                                {mat.sku || '-'}
                              </span>
                              คงเหลือ {formatNum(mat.current_stock)} {mat.unit}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="any"
                              data-steel-in={idx}
                              value={r.inQty}
                              disabled={outActive}
                              onChange={(e) => handleEntryInput(mat.id, 'inQty', e.target.value)}
                              onKeyDown={(e) => handleEntryKeyDown(e, idx, 'in')}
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
                              data-steel-out={idx}
                              value={r.outQty}
                              disabled={inActive}
                              onChange={(e) => handleEntryInput(mat.id, 'outQty', e.target.value)}
                              onKeyDown={(e) => handleEntryKeyDown(e, idx, 'out')}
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

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="submit"
                disabled={savingEntry || rebarMaterials.length === 0}
                className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                {savingEntry ? 'กำลังบันทึก...' : editRefNo ? '💾 บันทึกการแก้ไข' : '💾 บันทึกรายการ'}
              </button>
              <button
                type="button"
                onClick={() => setEntryRows({})}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                ล้างช่องกรอก
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ========== TAB 3: HISTORY CARDS (แก้ไข/ลบทั้งชุด) ========== */}
      {tab === 'history' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900">📂 ประวัติการบันทึก รับ/เบิก (แยกตามชุดรายการ)</h3>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="search"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="ค้นหาเลขที่ / ใบเบิก Precast / หมายเหตุ..."
                  className="pl-9 pr-3 py-2 w-64 rounded-xl border border-slate-300 bg-white text-sm"
                />
              </div>
              <button
                type="button"
                onClick={() => setSortDesc((v) => !v)}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {sortDesc ? 'วันที่: ใหม่ → เก่า ↕' : 'วันที่: เก่า → ใหม่ ↕'}
              </button>
            </div>
          </div>

          {historyGroups.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              ยังไม่มีประวัติการบันทึก รับ/เบิก เหล็กเส้น
            </div>
          ) : (
            <div className="space-y-2.5">
              {historyGroups.map((g) => (
                <div
                  key={g.ref_no}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900 text-base"># {g.ref_no}</span>
                      <span className="text-xs text-slate-500">📅 {formatThaiDate(g.date)}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-sm">
                      <span className="text-slate-600">{g.item_count} รายการ</span>
                      {g.total_in > 0 && (
                        <span className="font-semibold text-emerald-600">
                          รับเข้า +{formatNum(g.total_in)} เส้น
                        </span>
                      )}
                      {g.total_out > 0 && (
                        <span className="font-semibold text-rose-600">
                          เบิกออก -{formatNum(g.total_out)} เส้น
                        </span>
                      )}
                    </div>
                    {g.note && <div className="text-xs text-slate-500">หมายเหตุ: {g.note}</div>}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 justify-end">
                    <button
                      type="button"
                      onClick={() => openEditGroup(g)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      แก้ไข
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteGroup(g.ref_no)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      ลบทั้งชุด
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========== TAB 4: SETTINGS (ตารางสต๊อกเริ่มต้นทุกขนาด + เพิ่มรายการ) ========== */}
      {tab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">⚙️ ตั้งค่าสต๊อกเริ่มต้น และ จุดแจ้งเตือน</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  กำหนดยอดสต๊อกปัจจุบัน/ยกมา (เส้น) และจำนวนขั้นต่ำให้แจ้งเตือนสีส้มเมื่อใกล้หมด
                </p>
              </div>
              <button
                type="button"
                onClick={handleEnsureDefault}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                เติม 10 ขนาด (V.9)
              </button>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 text-left">รายการเหล็ก</th>
                    <th className="px-3 py-2.5 text-center">ยอดสต๊อก (เส้น)</th>
                    <th className="px-3 py-2.5 text-center">แจ้งเตือนต่ำกว่า</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rebarMaterials.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900">{m.name}</div>
                        <span className="text-[11px] font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                          {m.sku || '-'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="number"
                          inputMode="decimal"
                          step="any"
                          value={configRows[m.id]?.current_stock ?? '0'}
                          onChange={(e) =>
                            setConfigRows((prev) => ({
                              ...prev,
                              [m.id]: { ...(prev[m.id] || {}), current_stock: e.target.value },
                            }))
                          }
                          className="w-24 text-center rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-semibold"
                        />
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          value={configRows[m.id]?.min_stock ?? '0'}
                          onChange={(e) =>
                            setConfigRows((prev) => ({
                              ...prev,
                              [m.id]: { ...(prev[m.id] || {}), min_stock: e.target.value },
                            }))
                          }
                          className="w-24 text-center rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-semibold"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <button
              type="button"
              onClick={handleSaveConfig}
              disabled={savingConfig || rebarMaterials.length === 0}
              className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              {savingConfig ? 'กำลังบันทึก...' : '💾 บันทึกสต๊อกเริ่มต้นทั้งหมด'}
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4 h-fit">
            <div>
              <h3 className="text-base font-bold text-slate-900">➕ เพิ่มขนาดเหล็กใหม่</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                เพิ่มรายการเหล็กขนาดอื่นนอกเหนือจาก 10 ขนาดตั้งต้น
              </p>
            </div>
            <form onSubmit={handleAddRebarItem} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">ขนาด</label>
                <input
                  type="text"
                  value={newSize}
                  onChange={(e) => setNewSize(e.target.value)}
                  placeholder="เช่น Ø 28"
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">ความยาว (ซม.)</label>
                <input
                  type="number"
                  min="100"
                  step="100"
                  value={newLengthCm}
                  onChange={(e) => setNewLengthCm(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  รหัสเหล็ก <span className="font-normal text-slate-400">(เว้นว่างได้)</span>
                </label>
                <input
                  type="text"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="เช่น DB28-1200"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer"
              >
                ➕ เพิ่มรายการเหล็ก
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
