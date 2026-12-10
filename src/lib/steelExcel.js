import * as XLSX from 'xlsx'

const MOVEMENT_TYPE_TH = {
  in: 'รับเข้า',
  out: 'เบิกออก',
  adjust: 'ปรับยอด',
  return_cancel: 'คืนจากยกเลิก/แก้',
}

function sanitizeSheetName(name) {
  return String(name || 'Sheet')
    .replace(/[\\/?*[\]:]/g, '-')
    .slice(0, 31)
}

function formatDateTimeTh(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  return d.toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' })
}

export function exportRebarStockExcel({ materials = [], movements = [] }) {
  const wb = XLSX.utils.book_new()

  const rebarMaterials = materials
    .filter((m) => m.category === 'rebar')
    .sort((a, b) => {
      const da = Number(a.diameter_mm || 999)
      const db = Number(b.diameter_mm || 999)
      if (da !== db) return da - db
      const la = Number(a.length_m || 999)
      const lb = Number(b.length_m || 999)
      if (la !== lb) return la - lb
      return String(a.name || '').localeCompare(String(b.name || ''), 'th')
    })

  const rebarMap = new Map(rebarMaterials.map((m) => [m.id, m]))
  const rebarMovements = movements.filter((mv) => rebarMap.has(mv.material_id))

  // ชีต 1: ยอดคงเหลือเหล็กเส้นปัจจุบัน
  const summaryRows = rebarMaterials.map((m) => {
    const qty = Number(m.current_stock || 0)
    const wPerUnit = Number(m.weight_per_unit_kg || 0)
    return {
      'รหัสเหล็ก (SKU)': m.sku || '',
      'รายการเหล็ก': m.name,
      'ขนาด (มม.)': m.diameter_mm || '',
      'ความยาว (ม.)': m.length_m || '',
      'คงเหลือปัจจุบัน (เส้น)': qty,
      'น้ำหนัก/เส้น (กก.)': wPerUnit || '',
      'น้ำหนักรวม (กก.)': wPerUnit ? Number((qty * wPerUnit).toFixed(2)) : '',
      'จุดแจ้งเตือน (เส้น)': Number(m.min_stock || 0),
    }
  })

  const wsSummary = XLSX.utils.json_to_sheet(
    summaryRows.length ? summaryRows : [{ 'หมายเหตุ': 'ยังไม่มีรายการเหล็กเส้นในคลัง' }],
  )
  wsSummary['!cols'] = [
    { wch: 15 }, { wch: 30 }, { wch: 12 }, { wch: 13 },
    { wch: 20 }, { wch: 16 }, { wch: 16 }, { wch: 16 },
  ]
  XLSX.utils.book_append_sheet(wb, wsSummary, 'ยอดคงเหลือเหล็กเส้น')

  // ชีต 2: ประวัติรับ-เบิกเหล็กทั้งหมด
  const allMovRows = rebarMovements.map((mv) => {
    const mat = rebarMap.get(mv.material_id)
    return {
      'วันที่/เวลา': formatDateTimeTh(mv.created_at),
      'เลขที่ใบเบิก / งาน Precast': mv.reference_order_no || '',
      'รหัสเหล็ก': mat?.sku || '',
      'รายการเหล็ก': mat?.name || '',
      'ประเภท': MOVEMENT_TYPE_TH[mv.movement_type] || mv.movement_type,
      'จำนวน (เส้น)': Number(mv.quantity || 0),
      'คงเหลือหลังทำรายการ': Number(mv.balance_after || 0),
      'หมายเหตุ': mv.note || '',
    }
  })

  const wsAll = XLSX.utils.json_to_sheet(
    allMovRows.length ? allMovRows : [{ 'หมายเหตุ': 'ยังไม่มีประวัติการรับ/เบิกเหล็กเส้น' }],
  )
  wsAll['!cols'] = [
    { wch: 18 }, { wch: 22 }, { wch: 14 }, { wch: 28 },
    { wch: 14 }, { wch: 14 }, { wch: 18 }, { wch: 28 },
  ]
  XLSX.utils.book_append_sheet(wb, wsAll, 'ประวัติรับ-เบิกเหล็ก')

  // ชีต 3+: แยกตามเลขที่รายการ (เหมือน V.9 สูงสุด 25 ชุดล่าสุด)
  const grouped = new Map()
  for (const mv of rebarMovements) {
    const ref = String(mv.reference_order_no || '').trim()
    if (!ref) continue
    if (!grouped.has(ref)) grouped.set(ref, [])
    grouped.get(ref).push(mv)
  }

  const usedNames = new Set(['ยอดคงเหลือเหล็กเส้น', 'ประวัติรับ-เบิกเหล็ก'])
  let sheetCount = 0
  for (const [ref, rows] of grouped.entries()) {
    if (sheetCount >= 25) break
    let sn = sanitizeSheetName(ref)
    let idx = 1
    while (usedNames.has(sn)) sn = sanitizeSheetName(`${ref}_${idx++}`)
    usedNames.add(sn)
    sheetCount += 1

    const refRows = rows.map((mv) => {
      const mat = rebarMap.get(mv.material_id)
      return {
        'วันที่/เวลา': formatDateTimeTh(mv.created_at),
        'รหัสเหล็ก': mat?.sku || '',
        'รายการเหล็ก': mat?.name || '',
        'ประเภท': MOVEMENT_TYPE_TH[mv.movement_type] || mv.movement_type,
        'จำนวน (เส้น)': Number(mv.quantity || 0),
        'คงเหลือหลังทำรายการ': Number(mv.balance_after || 0),
        'หมายเหตุ': mv.note || '',
      }
    })
    const ws = XLSX.utils.json_to_sheet(refRows)
    ws['!cols'] = [
      { wch: 18 }, { wch: 14 }, { wch: 28 },
      { wch: 14 }, { wch: 14 }, { wch: 18 }, { wch: 24 },
    ]
    XLSX.utils.book_append_sheet(wb, ws, sn)
  }

  const now = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  const filename = `SRRC_Steel_Report_${pad(now.getDate())}${pad(now.getMonth() + 1)}${now.getFullYear()}_${pad(now.getHours())}${pad(now.getMinutes())}.xlsx`
  XLSX.writeFile(wb, filename)
  return filename
}
