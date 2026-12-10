import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient.js'
import { generateNextOrderNo } from './orderNumber.js'
import { formatThaiOrderDatePrefix } from './thaiDate.js'
import {
  SEED_PROJECTS,
  SEED_MATERIALS,
  ALL_SEED_REQUISITIONS,
} from '../data/seed2569.js'

const LOCAL_DB_KEY = 'srrc_local_db_v1'
export const PHOTO_BUCKET = 'srrc-slip-photos'

function createId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function nowIso() {
  return new Date().toISOString()
}

function emptyLocalDb() {
  return {
    projects: [],
    archived_monthly_summaries: [],
    materials: [],
    requisitions: [],
    requisition_items: [],
    stock_movements: [],
    app_settings: {},
    backup_snapshots: [],
  }
}

function readLocalDb() {
  if (typeof localStorage === 'undefined') return emptyLocalDb()
  try {
    const raw = localStorage.getItem(LOCAL_DB_KEY)
    if (!raw) return emptyLocalDb()
    const parsed = JSON.parse(raw)
    return { ...emptyLocalDb(), ...parsed }
  } catch {
    return emptyLocalDb()
  }
}

function writeLocalDb(db) {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db))
}

export function resetLocalDatabase() {
  const fresh = emptyLocalDb()
  writeLocalDb(fresh)
  return fresh
}

export function isCloudMode() {
  return isSupabaseConfigured()
}

// ============================================================================
// App Settings (Dropdown History, Daily Order Counters, PIN)
// ============================================================================

export async function getAppSetting(key, defaultValue = null) {
  const sb = getSupabaseClient()
  if (sb) {
    const { data, error } = await sb
      .from('app_settings')
      .select('value')
      .eq('key', key)
      .maybeSingle()
    if (error) throw error
    return data?.value ?? defaultValue
  }

  const db = readLocalDb()
  return db.app_settings[key] ?? defaultValue
}

export async function setAppSetting(key, value) {
  const sb = getSupabaseClient()
  if (sb) {
    const { error } = await sb
      .from('app_settings')
      .upsert({ key, value, updated_at: nowIso() }, { onConflict: 'key' })
    if (error) throw error
    return value
  }

  const db = readLocalDb()
  db.app_settings[key] = value
  writeLocalDb(db)
  return value
}

async function recordPersonHistory(slip) {
  const current = (await getAppSetting('person_history', null)) || {
    requesters: [],
    supervisors: [],
    approvers: [],
    preparers: [],
    source_depts: [],
  }

  const addUnique = (arr, val) => {
    const clean = String(val || '').trim()
    if (!clean) return arr
    return [clean, ...arr.filter((x) => x !== clean)].slice(0, 40)
  }

  const next = {
    requesters: addUnique(current.requesters || [], slip.requester),
    supervisors: addUnique(current.supervisors || [], slip.supervisor),
    approvers: addUnique(
      addUnique(current.approvers || [], slip.approver_1),
      slip.approver_2,
    ),
    preparers: addUnique(current.preparers || [], slip.preparer),
    source_depts: addUnique(current.source_depts || [], slip.source_dept),
  }

  await setAppSetting('person_history', next)
}

// ============================================================================
// Projects
// ============================================================================

export async function listProjects() {
  const sb = getSupabaseClient()
  if (sb) {
    const { data, error } = await sb.from('projects').select('*').order('name')
    if (error) throw error
    return data || []
  }

  const db = readLocalDb()
  return [...db.projects].sort((a, b) => a.name.localeCompare(b.name, 'th'))
}

export async function createProject(payload) {
  const row = {
    id: createId(),
    code: payload.code || null,
    name: String(payload.name || '').trim(),
    status: payload.status || 'active',
    archived_concrete_m3: Number(payload.archived_concrete_m3 || 0),
    archived_rebar_kg: Number(payload.archived_rebar_kg || 0),
    archived_slip_count: Number(payload.archived_slip_count || 0),
    created_at: nowIso(),
    updated_at: nowIso(),
  }

  const sb = getSupabaseClient()
  if (sb) {
    const { data, error } = await sb.from('projects').insert(row).select().single()
    if (error) throw error
    return data
  }

  const db = readLocalDb()
  const existing = db.projects.find((p) => p.name === row.name)
  if (existing) return existing
  db.projects.push(row)
  writeLocalDb(db)
  return row
}

export async function updateProject(id, patch) {
  const sb = getSupabaseClient()
  if (sb) {
    const { data, error } = await sb
      .from('projects')
      .update({ ...patch, updated_at: nowIso() })
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data
  }

  const db = readLocalDb()
  const idx = db.projects.findIndex((p) => p.id === id)
  if (idx === -1) throw new Error('ไม่พบโครงการ')
  db.projects[idx] = { ...db.projects[idx], ...patch, updated_at: nowIso() }
  writeLocalDb(db)
  return db.projects[idx]
}

// ============================================================================
// Materials & Stock
// ============================================================================

export async function listMaterials() {
  const sb = getSupabaseClient()
  if (sb) {
    const { data, error } = await sb.from('materials').select('*').order('name')
    if (error) throw error
    return data || []
  }

  const db = readLocalDb()
  return [...db.materials].sort((a, b) => a.name.localeCompare(b.name, 'th'))
}

export async function createMaterial(payload) {
  const row = {
    id: createId(),
    sku: payload.sku || null,
    name: String(payload.name || '').trim(),
    category: payload.category || 'other',
    unit: payload.unit || 'ชิ้น',
    diameter_mm: payload.diameter_mm ?? null,
    length_m: payload.length_m ?? null,
    weight_per_unit_kg: payload.weight_per_unit_kg ?? null,
    unit_price: payload.unit_price ?? null,
    track_stock: payload.track_stock !== false,
    current_stock: Number(payload.current_stock || 0),
    min_stock: Number(payload.min_stock || 0),
    pending_qty: Number(payload.pending_qty || 0),
    created_at: nowIso(),
    updated_at: nowIso(),
  }

  const sb = getSupabaseClient()
  if (sb) {
    const { data, error } = await sb.from('materials').insert(row).select().single()
    if (error) throw error
    return data
  }

  const db = readLocalDb()
  const existing = db.materials.find((m) => m.name === row.name)
  if (existing) return existing
  db.materials.push(row)
  writeLocalDb(db)
  return row
}

export async function updateMaterial(id, patch) {
  const sb = getSupabaseClient()
  if (sb) {
    const { data, error } = await sb
      .from('materials')
      .update({ ...patch, updated_at: nowIso() })
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data
  }

  const db = readLocalDb()
  const idx = db.materials.findIndex((m) => m.id === id)
  if (idx === -1) throw new Error('ไม่พบสินค้าในสต๊อก')
  db.materials[idx] = { ...db.materials[idx], ...patch, updated_at: nowIso() }
  writeLocalDb(db)
  return db.materials[idx]
}

export async function listStockMovements(materialId = null) {
  const sb = getSupabaseClient()
  if (sb) {
    let query = sb
      .from('stock_movements')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200)
    if (materialId) query = query.eq('material_id', materialId)
    const { data, error } = await query
    if (error) throw error
    return data || []
  }

  const db = readLocalDb()
  let rows = [...db.stock_movements]
  if (materialId) rows = rows.filter((r) => r.material_id === materialId)
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at))
}

export async function adjustStock({
  materialId,
  movementType,
  quantity,
  referenceOrderNo = '',
  note = '',
  createdBy = '',
}) {
  const qty = Number(quantity)
  if (!Number.isFinite(qty) || qty === 0) return null

  const sb = getSupabaseClient()
  if (sb) {
    const { data: mat, error: fetchErr } = await sb
      .from('materials')
      .select('*')
      .eq('id', materialId)
      .single()
    if (fetchErr) throw fetchErr
    if (!mat.track_stock) return mat

    const current = Number(mat.current_stock || 0)
    let nextBalance = current
    if (movementType === 'in' || movementType === 'return_cancel') {
      nextBalance = current + Math.abs(qty)
    } else if (movementType === 'out') {
      nextBalance = current - Math.abs(qty)
    } else if (movementType === 'adjust') {
      nextBalance = qty
    }

    const { error: updErr } = await sb
      .from('materials')
      .update({ current_stock: nextBalance, updated_at: nowIso() })
      .eq('id', materialId)
    if (updErr) throw updErr

    const { error: movErr } = await sb.from('stock_movements').insert({
      id: createId(),
      material_id: materialId,
      movement_type: movementType,
      quantity: Math.abs(qty),
      balance_after: nextBalance,
      reference_order_no: referenceOrderNo,
      note,
      created_by: createdBy,
      created_at: nowIso(),
    })
    if (movErr) throw movErr
    return { ...mat, current_stock: nextBalance }
  }

  const db = readLocalDb()
  const idx = db.materials.findIndex((m) => m.id === materialId)
  if (idx === -1) return null
  const mat = db.materials[idx]
  if (!mat.track_stock) return mat

  const current = Number(mat.current_stock || 0)
  let nextBalance = current
  if (movementType === 'in' || movementType === 'return_cancel') {
    nextBalance = current + Math.abs(qty)
  } else if (movementType === 'out') {
    nextBalance = current - Math.abs(qty)
  } else if (movementType === 'adjust') {
    nextBalance = qty
  }

  db.materials[idx] = { ...mat, current_stock: nextBalance, updated_at: nowIso() }
  db.stock_movements.push({
    id: createId(),
    material_id: materialId,
    movement_type: movementType,
    quantity: Math.abs(qty),
    balance_after: nextBalance,
    reference_order_no: referenceOrderNo,
    note,
    created_by: createdBy,
    created_at: nowIso(),
  })
  writeLocalDb(db)
  return db.materials[idx]
}

export const DEFAULT_REBAR_ITEMS_V9 = [
  { sku: 'RB6-1000',  name: 'เหล็กเส้นกลม Ø 6 (ยาว 10 ม.)',  diameter_mm: 6,  length_m: 10, weight_per_unit_kg: 2.22 },
  { sku: 'RB9-1000',  name: 'เหล็กเส้นกลม Ø 9 (ยาว 10 ม.)',  diameter_mm: 9,  length_m: 10, weight_per_unit_kg: 4.99 },
  { sku: 'DB12-1000', name: 'เหล็กข้ออ้อย Ø 12 (ยาว 10 ม.)', diameter_mm: 12, length_m: 10, weight_per_unit_kg: 8.88 },
  { sku: 'DB12-1200', name: 'เหล็กข้ออ้อย Ø 12 (ยาว 12 ม.)', diameter_mm: 12, length_m: 12, weight_per_unit_kg: 10.656 },
  { sku: 'DB16-1000', name: 'เหล็กข้ออ้อย Ø 16 (ยาว 10 ม.)', diameter_mm: 16, length_m: 10, weight_per_unit_kg: 15.78 },
  { sku: 'DB16-1200', name: 'เหล็กข้ออ้อย Ø 16 (ยาว 12 ม.)', diameter_mm: 16, length_m: 12, weight_per_unit_kg: 18.936 },
  { sku: 'DB20-1000', name: 'เหล็กข้ออ้อย Ø 20 (ยาว 10 ม.)', diameter_mm: 20, length_m: 10, weight_per_unit_kg: 24.66 },
  { sku: 'DB20-1200', name: 'เหล็กข้ออ้อย Ø 20 (ยาว 12 ม.)', diameter_mm: 20, length_m: 12, weight_per_unit_kg: 29.592 },
  { sku: 'DB25-1000', name: 'เหล็กข้ออ้อย Ø 25 (ยาว 10 ม.)', diameter_mm: 25, length_m: 10, weight_per_unit_kg: 38.53 },
  { sku: 'DB25-1200', name: 'เหล็กข้ออ้อย Ø 25 (ยาว 12 ม.)', diameter_mm: 25, length_m: 12, weight_per_unit_kg: 46.236 },
]

export async function ensureDefaultRebarItems() {
  const existing = await listMaterials()
  const skuSet = new Set(existing.map((m) => String(m.sku || '').toUpperCase()))
  const dimSet = new Set(
    existing
      .filter((m) => m.category === 'rebar' && m.diameter_mm && m.length_m)
      .map((m) => `${Number(m.diameter_mm)}_${Number(m.length_m)}`),
  )

  let created = 0
  for (const item of DEFAULT_REBAR_ITEMS_V9) {
    const dimKey = `${item.diameter_mm}_${item.length_m}`
    if (skuSet.has(item.sku) || dimSet.has(dimKey)) continue
    await createMaterial({
      sku: item.sku,
      name: item.name,
      category: 'rebar',
      unit: 'เส้น',
      diameter_mm: item.diameter_mm,
      length_m: item.length_m,
      weight_per_unit_kg: item.weight_per_unit_kg,
      track_stock: true,
      current_stock: 0,
      min_stock: 10,
    })
    created += 1
  }
  return { created, total: DEFAULT_REBAR_ITEMS_V9.length }
}

function formatBatchDatePrefix(isoDate) {
  if (isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    const [y, m, d] = isoDate.split('-')
    return `${d}${m}${y}`
  }
  const now = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(now.getDate())}${pad(now.getMonth() + 1)}${now.getFullYear()}`
}

export async function batchAdjustRebarStock({
  date = '',
  refNo = '',
  note = '',
  entries = [],
  createdBy = '',
}) {
  const validEntries = entries.filter(
    (e) =>
      e.materialId &&
      (e.movementType === 'in' || e.movementType === 'out') &&
      Number(e.quantity) > 0,
  )
  if (validEntries.length === 0) {
    throw new Error('กรุณากรอกจำนวนรับเข้า หรือ เบิกออก อย่างน้อย 1 รายการ')
  }

  let finalRef = String(refNo || '').trim()
  if (!finalRef) {
    const prefix = formatBatchDatePrefix(date)
    const movements = await listStockMovements()
    let maxSeq = 0
    for (const m of movements) {
      const ref = String(m.reference_order_no || '')
      if (ref.startsWith(`${prefix}#`)) {
        const seq = parseInt(ref.slice(prefix.length + 1), 10)
        if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq
      }
    }
    finalRef = `${prefix}#${maxSeq + 1}`
  }

  const cleanNote = String(note || '').trim()
  const dateTag = date ? `[${date}]` : ''
  const combinedNote = [dateTag, cleanNote].filter(Boolean).join(' ')

  for (const entry of validEntries) {
    const defaultLabel = entry.movementType === 'in' ? 'รับเหล็กเข้าคลัง (ด่วน)' : 'เบิกเหล็กออก (ด่วน)'
    await adjustStock({
      materialId: entry.materialId,
      movementType: entry.movementType,
      quantity: Number(entry.quantity),
      referenceOrderNo: finalRef,
      note: combinedNote || defaultLabel,
      createdBy,
    })
  }

  return { refNo: finalRef, count: validEntries.length }
}

export async function deleteRebarBatch(refNo) {
  const cleanRef = String(refNo || '').trim()
  if (!cleanRef) throw new Error('ไม่พบเลขที่ชุดรายการที่ต้องการลบ')

  const sb = getSupabaseClient()
  if (sb) {
    const { data: rows, error: fetchErr } = await sb
      .from('stock_movements')
      .select('*')
      .eq('reference_order_no', cleanRef)
    if (fetchErr) throw fetchErr
    const list = rows || []
    if (list.length === 0) return { deletedCount: 0 }

    // คำนวณยอดที่ต้องย้อนคืนต่อ material_id
    const deltaMap = new Map()
    for (const r of list) {
      const q = Math.abs(Number(r.quantity || 0))
      const delta = r.movement_type === 'in' ? -q : r.movement_type === 'out' ? q : 0
      if (delta !== 0) {
        deltaMap.set(r.material_id, (deltaMap.get(r.material_id) || 0) + delta)
      }
    }

    for (const [matId, delta] of deltaMap.entries()) {
      const { data: mat, error: mErr } = await sb
        .from('materials')
        .select('current_stock, track_stock')
        .eq('id', matId)
        .single()
      if (mErr || !mat || !mat.track_stock) continue
      const nextBalance = Number(mat.current_stock || 0) + delta
      const { error: uErr } = await sb
        .from('materials')
        .update({ current_stock: nextBalance, updated_at: nowIso() })
        .eq('id', matId)
      if (uErr) throw uErr
    }

    const { error: delErr } = await sb
      .from('stock_movements')
      .delete()
      .eq('reference_order_no', cleanRef)
    if (delErr) throw delErr
    return { deletedCount: list.length }
  }

  const db = readLocalDb()
  const targets = db.stock_movements.filter((m) => m.reference_order_no === cleanRef)
  if (targets.length === 0) return { deletedCount: 0 }

  for (const r of targets) {
    const idx = db.materials.findIndex((m) => m.id === r.material_id)
    if (idx === -1 || !db.materials[idx].track_stock) continue
    const q = Math.abs(Number(r.quantity || 0))
    const cur = Number(db.materials[idx].current_stock || 0)
    const nextBalance =
      r.movement_type === 'in' ? cur - q : r.movement_type === 'out' ? cur + q : cur
    db.materials[idx] = {
      ...db.materials[idx],
      current_stock: nextBalance,
      updated_at: nowIso(),
    }
  }

  db.stock_movements = db.stock_movements.filter((m) => m.reference_order_no !== cleanRef)
  writeLocalDb(db)
  return { deletedCount: targets.length }
}

export async function replaceRebarBatch({
  oldRefNo,
  date = '',
  refNo = '',
  note = '',
  entries = [],
  createdBy = '',
}) {
  if (!entries || entries.length === 0) {
    throw new Error('กรุณากรอกจำนวนรับเข้า หรือ เบิกออก อย่างน้อย 1 รายการ')
  }
  await deleteRebarBatch(oldRefNo)
  return batchAdjustRebarStock({
    date,
    refNo: String(refNo || '').trim() || oldRefNo,
    note,
    entries,
    createdBy,
  })
}

export async function batchUpdateRebarConfig(updates = []) {
  for (const u of updates) {
    if (!u.id) continue
    await updateMaterial(u.id, {
      current_stock: Number(u.current_stock || 0),
      min_stock: Number(u.min_stock || 0),
    })
  }
  return { updated: updates.length }
}

async function applySlipStockDelta(slip, items, direction) {
  const movementType = direction === 'deduct' ? 'out' : 'return_cancel'
  const note =
    direction === 'deduct'
      ? `ตัดสต๊อกตามใบเบิก ${slip.order_no}`
      : `คืนสต๊อกจากการยกเลิก/แก้ไขใบเบิก ${slip.order_no}`

  for (const item of items) {
    if (item.fulfillment_type !== 'stock' || !item.material_id) continue
    const qty = Number(item.quantity || 0)
    if (qty <= 0) continue
    await adjustStock({
      materialId: item.material_id,
      movementType,
      quantity: qty,
      referenceOrderNo: slip.order_no,
      note,
      createdBy: slip.approver_1 || slip.requester || '',
    })
  }
}

// ============================================================================
// Requisitions (CRUD + Approve / Cancel / Revise)
// ============================================================================

export async function getNextOrderNo({ date = new Date(), series = 'A' } = {}) {
  const datePrefix = formatThaiOrderDatePrefix(date)
  const normalizedSeries = String(series || 'A').trim().toUpperCase()
  const prefixKey = `${datePrefix}-${normalizedSeries}`

  const counters = (await getAppSetting('daily_order_counters', {})) || {}
  const lastSeq = Number(counters[prefixKey] || 0)

  const sb = getSupabaseClient()
  let existingOrderNos = []
  if (sb) {
    const { data, error } = await sb
      .from('requisitions')
      .select('order_no')
      .ilike('order_no', `${prefixKey}%`)
    if (error) throw error
    existingOrderNos = (data || []).map((r) => r.order_no)
  } else {
    const db = readLocalDb()
    existingOrderNos = db.requisitions.map((r) => r.order_no)
  }

  return generateNextOrderNo({
    date,
    series: normalizedSeries,
    existingOrderNos,
    lastSeq,
  })
}

export async function listRequisitions(filters = {}) {
  const sb = getSupabaseClient()
  let slips = []
  let allItems = []

  if (sb) {
    let query = sb
      .from('requisitions')
      .select('*')
      .order('order_date', { ascending: false })
      .order('created_at', { ascending: false })
    if (filters.status) query = query.eq('status', filters.status)
    if (filters.slip_type) query = query.eq('slip_type', filters.slip_type)
    if (filters.project_name) query = query.eq('project_name', filters.project_name)

    const { data, error } = await query
    if (error) throw error
    slips = data || []

    if (slips.length > 0) {
      const ids = slips.map((s) => s.id)
      const { data: itemRows, error: itemErr } = await sb
        .from('requisition_items')
        .select('*')
        .in('requisition_id', ids)
        .order('line_no')
      if (itemErr) throw itemErr
      allItems = itemRows || []
    }
  } else {
    const db = readLocalDb()
    slips = [...db.requisitions]
    if (filters.status) slips = slips.filter((s) => s.status === filters.status)
    if (filters.slip_type) slips = slips.filter((s) => s.slip_type === filters.slip_type)
    if (filters.project_name) slips = slips.filter((s) => s.project_name === filters.project_name)
    slips.sort((a, b) => {
      const cmp = String(b.order_date || '').localeCompare(String(a.order_date || ''))
      return cmp !== 0 ? cmp : String(b.created_at || '').localeCompare(String(a.created_at || ''))
    })
    allItems = db.requisition_items
  }

  const itemsByReqId = new Map()
  for (const item of allItems) {
    if (!itemsByReqId.has(item.requisition_id)) itemsByReqId.set(item.requisition_id, [])
    itemsByReqId.get(item.requisition_id).push(item)
  }

  return slips.map((s) => ({
    ...s,
    items: (itemsByReqId.get(s.id) || []).sort((a, b) => (a.line_no || 0) - (b.line_no || 0)),
  }))
}

export async function getRequisitionById(id) {
  const sb = getSupabaseClient()
  if (sb) {
    const { data: slip, error } = await sb
      .from('requisitions')
      .select('*')
      .eq('id', id)
      .maybeSingle()
    if (error) throw error
    if (!slip) return null

    const { data: items, error: itemErr } = await sb
      .from('requisition_items')
      .select('*')
      .eq('requisition_id', id)
      .order('line_no')
    if (itemErr) throw itemErr
    return { ...slip, items: items || [] }
  }

  const db = readLocalDb()
  const slip = db.requisitions.find((r) => r.id === id)
  if (!slip) return null
  const items = db.requisition_items
    .filter((it) => it.requisition_id === id)
    .sort((a, b) => (a.line_no || 0) - (b.line_no || 0))
  return { ...slip, items }
}

function normalizeItems(reqId, rawItems = []) {
  return rawItems.map((it, idx) => ({
    id: it.id || createId(),
    requisition_id: reqId,
    line_no: it.line_no ?? idx + 1,
    material_id: it.material_id || null,
    item_name: String(it.item_name || '').trim(),
    quantity: Number(it.quantity || 0),
    unit: it.unit || 'ชิ้น',
    weight_kg: Number(it.weight_kg || 0),
    unit_price: it.unit_price ?? null,
    total_price: it.total_price ?? null,
    fulfillment_type: it.fulfillment_type || 'stock',
    use_date: it.use_date || null,
    item_note: it.item_note || '',
  }))
}

export async function createRequisition(payload) {
  const reqId = payload.id || createId()
  const orderDate = payload.order_date || new Date().toISOString().slice(0, 10)
  const orderNo =
    payload.order_no ||
    (await getNextOrderNo({
      date: orderDate,
      series: payload.series || 'A',
    }))

  const status = payload.approveNow ? 'approved' : payload.status || 'pending'

  const slipRow = {
    id: reqId,
    order_no: orderNo,
    slip_type: payload.slip_type || 'material',
    order_date: orderDate,
    use_date: payload.use_date || orderDate,
    use_time: payload.use_time || '',
    purpose: payload.purpose || 'order',
    source_dept: payload.source_dept || '',
    project_id: payload.project_id || null,
    project_name: payload.project_name || '',
    site_detail: payload.site_detail || '',
    requester: payload.requester || '',
    supervisor: payload.supervisor || '',
    approver_1: payload.approver_1 || '',
    approver_1_date: payload.approver_1_date || null,
    approver_2: payload.approver_2 || '',
    approver_2_date: payload.approver_2_date || null,
    preparer: payload.preparer || '',
    preparer_date: payload.preparer_date || null,
    status,
    parent_order_no: payload.parent_order_no || null,
    notes: payload.notes || '',
    photos: Array.isArray(payload.photos) ? payload.photos : [],
    created_at: nowIso(),
    updated_at: nowIso(),
  }

  const itemRows = normalizeItems(reqId, payload.items || [])

  const sb = getSupabaseClient()
  if (sb) {
    const { data: inserted, error } = await sb
      .from('requisitions')
      .insert(slipRow)
      .select()
      .single()
    if (error) throw error

    if (itemRows.length > 0) {
      const { error: itemErr } = await sb.from('requisition_items').insert(itemRows)
      if (itemErr) throw itemErr
    }

    if (status === 'approved') {
      await applySlipStockDelta(inserted, itemRows, 'deduct')
    }
    await recordPersonHistory(inserted)
    return { ...inserted, items: itemRows }
  }

  const db = readLocalDb()
  db.requisitions.push(slipRow)
  db.requisition_items.push(...itemRows)
  writeLocalDb(db)

  if (status === 'approved') {
    await applySlipStockDelta(slipRow, itemRows, 'deduct')
  }
  await recordPersonHistory(slipRow)
  return { ...slipRow, items: itemRows }
}

export async function updateRequisition(id, payload) {
  const existing = await getRequisitionById(id)
  if (!existing) throw new Error('ไม่พบใบเบิกที่ต้องการแก้ไข')
  if (existing.status !== 'pending') {
    throw new Error('แก้ไขโดยตรงได้เฉพาะใบเบิกสถานะรออนุมัติ กรุณาใช้ "สร้างใบแก้ไข"')
  }

  const patch = {
    order_no: payload.order_no ?? existing.order_no,
    slip_type: payload.slip_type ?? existing.slip_type,
    order_date: payload.order_date ?? existing.order_date,
    use_date: payload.use_date ?? existing.use_date,
    use_time: payload.use_time ?? existing.use_time,
    purpose: payload.purpose ?? existing.purpose,
    source_dept: payload.source_dept ?? existing.source_dept,
    project_id: payload.project_id !== undefined ? payload.project_id : existing.project_id,
    project_name: payload.project_name ?? existing.project_name,
    site_detail: payload.site_detail ?? existing.site_detail,
    requester: payload.requester ?? existing.requester,
    supervisor: payload.supervisor ?? existing.supervisor,
    approver_1: payload.approver_1 ?? existing.approver_1,
    approver_1_date: payload.approver_1_date ?? existing.approver_1_date,
    approver_2: payload.approver_2 ?? existing.approver_2,
    approver_2_date: payload.approver_2_date ?? existing.approver_2_date,
    preparer: payload.preparer ?? existing.preparer,
    preparer_date: payload.preparer_date ?? existing.preparer_date,
    notes: payload.notes ?? existing.notes,
    photos: Array.isArray(payload.photos) ? payload.photos : existing.photos,
    updated_at: nowIso(),
  }

  const nextItems = payload.items ? normalizeItems(id, payload.items) : existing.items

  const sb = getSupabaseClient()
  if (sb) {
    const { data: updated, error } = await sb
      .from('requisitions')
      .update(patch)
      .eq('id', id)
      .select()
      .single()
    if (error) throw error

    if (payload.items) {
      await sb.from('requisition_items').delete().eq('requisition_id', id)
      if (nextItems.length > 0) {
        const { error: itemErr } = await sb.from('requisition_items').insert(nextItems)
        if (itemErr) throw itemErr
      }
    }

    await recordPersonHistory(updated)
    if (payload.approveNow) {
      return approveRequisition(id)
    }
    return { ...updated, items: nextItems }
  }

  const db = readLocalDb()
  const idx = db.requisitions.findIndex((r) => r.id === id)
  db.requisitions[idx] = { ...db.requisitions[idx], ...patch }
  if (payload.items) {
    db.requisition_items = db.requisition_items.filter((it) => it.requisition_id !== id)
    db.requisition_items.push(...nextItems)
  }
  writeLocalDb(db)

  await recordPersonHistory(db.requisitions[idx])
  if (payload.approveNow) {
    return approveRequisition(id)
  }
  return { ...db.requisitions[idx], items: nextItems }
}

export async function approveRequisition(id) {
  const slip = await getRequisitionById(id)
  if (!slip) throw new Error('ไม่พบใบเบิก')

  // Idempotent guard: ถ้าอนุมัติแล้วห้ามตัดสต๊อกซ้ำ
  if (slip.status === 'approved') return slip
  if (slip.status === 'cancelled' || slip.status === 'revised') {
    throw new Error(`ไม่สามารถอนุมัติใบเบิกสถานะ ${slip.status} ได้`)
  }

  const sb = getSupabaseClient()
  if (sb) {
    const { data: updated, error } = await sb
      .from('requisitions')
      .update({ status: 'approved', updated_at: nowIso() })
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    await applySlipStockDelta(updated, slip.items, 'deduct')
    return { ...updated, items: slip.items }
  }

  const db = readLocalDb()
  const idx = db.requisitions.findIndex((r) => r.id === id)
  db.requisitions[idx] = { ...db.requisitions[idx], status: 'approved', updated_at: nowIso() }
  writeLocalDb(db)

  await applySlipStockDelta(db.requisitions[idx], slip.items, 'deduct')
  return { ...db.requisitions[idx], items: slip.items }
}

export async function cancelRequisition(id) {
  const slip = await getRequisitionById(id)
  if (!slip) throw new Error('ไม่พบใบเบิก')
  if (slip.status === 'cancelled') return slip

  const wasApproved = slip.status === 'approved'

  const sb = getSupabaseClient()
  if (sb) {
    const { data: updated, error } = await sb
      .from('requisitions')
      .update({ status: 'cancelled', updated_at: nowIso() })
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    if (wasApproved) {
      await applySlipStockDelta(updated, slip.items, 'return')
    }
    return { ...updated, items: slip.items }
  }

  const db = readLocalDb()
  const idx = db.requisitions.findIndex((r) => r.id === id)
  db.requisitions[idx] = { ...db.requisitions[idx], status: 'cancelled', updated_at: nowIso() }
  writeLocalDb(db)

  if (wasApproved) {
    await applySlipStockDelta(db.requisitions[idx], slip.items, 'return')
  }
  return { ...db.requisitions[idx], items: slip.items }
}

export async function reviseRequisition(originalId, newPayload) {
  const original = await getRequisitionById(originalId)
  if (!original) throw new Error('ไม่พบใบเบิกต้นฉบับ')

  const wasApproved = original.status === 'approved'

  const sb = getSupabaseClient()
  if (sb) {
    const { error } = await sb
      .from('requisitions')
      .update({ status: 'revised', updated_at: nowIso() })
      .eq('id', originalId)
    if (error) throw error
  } else {
    const db = readLocalDb()
    const idx = db.requisitions.findIndex((r) => r.id === originalId)
    db.requisitions[idx] = { ...db.requisitions[idx], status: 'revised', updated_at: nowIso() }
    writeLocalDb(db)
  }

  if (wasApproved) {
    await applySlipStockDelta(original, original.items, 'return')
  }

  const mergedPayload = {
    slip_type: original.slip_type,
    order_date: original.order_date,
    use_date: original.use_date,
    use_time: original.use_time,
    purpose: original.purpose,
    source_dept: original.source_dept,
    project_id: original.project_id,
    project_name: original.project_name,
    site_detail: original.site_detail,
    requester: original.requester,
    supervisor: original.supervisor,
    approver_1: original.approver_1,
    approver_2: original.approver_2,
    preparer: original.preparer,
    notes: original.notes,
    photos: original.photos,
    ...newPayload,
    id: undefined,
    parent_order_no: original.order_no,
  }

  return createRequisition(mergedPayload)
}

// ============================================================================
// Photos (Canvas Compression + Supabase Storage Upload)
// ============================================================================

export async function compressImageToDataUrl(file, maxWidth = 1280, quality = 0.78) {
  if (typeof FileReader === 'undefined' || typeof Image === 'undefined') {
    return ''
  }

  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

  if (typeof document === 'undefined') return dataUrl

  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const scale = img.width > maxWidth ? maxWidth / img.width : 1
      const width = Math.round(img.width * scale)
      const height = Math.round(img.height * scale)

      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(dataUrl)
        return
      }
      ctx.drawImage(img, 0, 0, width, height)
      resolve(canvas.toDataURL('image/jpeg', quality))
    }
    img.onerror = () => resolve(dataUrl)
    img.src = dataUrl
  })
}

export async function uploadSlipPhoto(file, orderNo = 'slip') {
  const compressedDataUrl = await compressImageToDataUrl(file)
  const sb = getSupabaseClient()
  if (!sb || !compressedDataUrl) {
    return compressedDataUrl
  }

  const res = await fetch(compressedDataUrl)
  const blob = await res.blob()
  const safeOrder = String(orderNo).replace(/[^a-zA-Z0-9_-]/g, '_')
  const filePath = `${safeOrder}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`

  const { error } = await sb.storage.from(PHOTO_BUCKET).upload(filePath, blob, {
    contentType: 'image/jpeg',
    upsert: false,
  })
  if (error) throw error

  const { data } = sb.storage.from(PHOTO_BUCKET).getPublicUrl(filePath)
  return data.publicUrl
}

// ============================================================================
// Backup, Archived Summaries & Purge
// ============================================================================

export async function listArchivedMonthlySummaries() {
  const sb = getSupabaseClient()
  if (sb) {
    const { data, error } = await sb
      .from('archived_monthly_summaries')
      .select('*')
      .order('year_be', { ascending: false })
      .order('month_no', { ascending: false })
    if (error) throw error
    return data || []
  }

  const db = readLocalDb()
  return [...db.archived_monthly_summaries]
}

export async function listBackupSnapshots() {
  const sb = getSupabaseClient()
  if (sb) {
    const { data, error } = await sb
      .from('backup_snapshots')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) throw error
    return data || []
  }

  const db = readLocalDb()
  return [...db.backup_snapshots].sort((a, b) => b.created_at.localeCompare(a.created_at))
}

export async function exportFullBackupJson() {
  const [projects, materials, requisitions, movements, summaries] = await Promise.all([
    listProjects(),
    listMaterials(),
    listRequisitions(),
    listStockMovements(),
    listArchivedMonthlySummaries(),
  ])

  return {
    schema_version: '1.0',
    exported_at: nowIso(),
    projects,
    materials,
    requisitions,
    stock_movements: movements,
    archived_monthly_summaries: summaries,
  }
}

export async function archiveAndPurgeRequisitions({ beforeDate, periodLabel }) {
  const [allRequisitions, projects, materials] = await Promise.all([
    listRequisitions(),
    listProjects(),
    listMaterials(),
  ])

  const toPurge = allRequisitions.filter((r) => String(r.order_date || '') < beforeDate)
  const materialById = new Map(materials.map((m) => [m.id, m]))
  const materialByName = new Map(materials.map((m) => [m.name, m]))
  const projectByName = new Map(projects.map((p) => [p.name, p]))

  // 1. บันทึก daily_order_counters สำหรับทุกใบที่จะลบ เพื่อไม่ให้เลขซ้ำหลังปิดงวด
  const existingCounters = (await getAppSetting('daily_order_counters', {})) || {}
  for (const slip of toPurge) {
    const match = String(slip.order_no || '').match(/^(\d{2}-\d{2}-\d{2}-[A-Z]+)(\d+)$/)
    if (!match) continue
    const prefixKey = match[1]
    const seq = Number(match[2])
    if (seq > Number(existingCounters[prefixKey] || 0)) {
      existingCounters[prefixKey] = seq
    }
  }
  await setAppSetting('daily_order_counters', existingCounters)

  // 2. สรุปยอดเฉพาะใบสถานะ approved และไม่นับ item ที่เป็น hold_no_issue
  const projectDeltas = new Map()
  const monthlyBuckets = new Map()

  for (const slip of toPurge) {
    if (slip.status !== 'approved') continue

    const dateParts = String(slip.order_date || '').split('-')
    const ceYear = Number(dateParts[0] || 2026)
    const yearBe = ceYear + 543
    const monthNo = Number(dateParts[1] || 1)
    const proj = projectByName.get(slip.project_name)
    const projKey = proj?.id || slip.project_name

    if (!projectDeltas.has(projKey)) {
      projectDeltas.set(projKey, { concreteM3: 0, rebarKg: 0, slipCount: 0, project: proj })
    }
    const pDelta = projectDeltas.get(projKey)
    pDelta.slipCount += 1

    const validItems = (slip.items || []).filter((it) => it.fulfillment_type !== 'hold_no_issue')
    for (const item of validItems) {
      const mat =
        (item.material_id && materialById.get(item.material_id)) ||
        materialByName.get(item.item_name)
      const category = slip.slip_type === 'concrete' ? 'concrete' : mat?.category || 'other'
      const qty = Number(item.quantity || 0)
      const weightKg = Number(item.weight_kg || 0)

      if (category === 'concrete') {
        pDelta.concreteM3 += qty
      } else if (category === 'rebar' || category === 'steel_plate') {
        pDelta.rebarKg += weightKg
      }

      const bucketKey = `${yearBe}|${monthNo}|${slip.project_name}|${category}`
      if (!monthlyBuckets.has(bucketKey)) {
        monthlyBuckets.set(bucketKey, {
          id: createId(),
          year_be: yearBe,
          month_no: monthNo,
          project_id: proj?.id || null,
          project_name: slip.project_name,
          category,
          total_qty: 0,
          total_weight_kg: 0,
          slip_count: 0,
          created_at: nowIso(),
        })
      }
      const bucket = monthlyBuckets.get(bucketKey)
      bucket.total_qty += qty
      bucket.total_weight_kg += weightKg
      bucket.slip_count += 1
    }
  }

  const summaryRows = Array.from(monthlyBuckets.values())

  // 3. อัปเดต projects, archived_monthly_summaries, backup_snapshots และลบใบเบิกเก่า
  for (const [, delta] of projectDeltas.entries()) {
    if (!delta.project) continue
    await updateProject(delta.project.id, {
      archived_concrete_m3: Number(delta.project.archived_concrete_m3 || 0) + delta.concreteM3,
      archived_rebar_kg: Number(delta.project.archived_rebar_kg || 0) + delta.rebarKg,
      archived_slip_count: Number(delta.project.archived_slip_count || 0) + delta.slipCount,
    })
  }

  const snapshot = {
    id: createId(),
    backup_type: 'archive_purge',
    period_label: periodLabel || `ก่อน ${beforeDate}`,
    record_count: toPurge.length,
    summary_json: { beforeDate, summaryRowsCount: summaryRows.length },
    created_at: nowIso(),
  }

  const backupPayload = {
    schema_version: '1.0',
    backup_type: 'archive_purge',
    period_label: snapshot.period_label,
    exported_at: nowIso(),
    projects: await listProjects(),
    materials,
    requisitions: toPurge,
    archived_monthly_summaries: summaryRows,
  }

  const sb = getSupabaseClient()
  if (sb) {
    if (summaryRows.length > 0) {
      const { error: sumErr } = await sb.from('archived_monthly_summaries').insert(summaryRows)
      if (sumErr) throw sumErr
    }
    const { error: snapErr } = await sb.from('backup_snapshots').insert(snapshot)
    if (snapErr) throw snapErr

    const purgeIds = toPurge.map((r) => r.id)
    if (purgeIds.length > 0) {
      const { error: delErr } = await sb.from('requisitions').delete().in('id', purgeIds)
      if (delErr) throw delErr
    }
  } else {
    const db = readLocalDb()
    db.archived_monthly_summaries.push(...summaryRows)
    db.backup_snapshots.push(snapshot)
    const purgeIdSet = new Set(toPurge.map((r) => r.id))
    db.requisitions = db.requisitions.filter((r) => !purgeIdSet.has(r.id))
    db.requisition_items = db.requisition_items.filter((it) => !purgeIdSet.has(it.requisition_id))
    writeLocalDb(db)
  }

  return {
    purgedCount: toPurge.length,
    summaryRows,
    snapshot,
    backupPayload,
  }
}

// ============================================================================
// Seed Data 2569 Importer
// ============================================================================

export async function importSeed2569() {
  const existingProjects = await listProjects()
  const projectMap = new Map(existingProjects.map((p) => [p.name, p]))
  for (const p of SEED_PROJECTS) {
    if (!projectMap.has(p.name)) {
      const created = await createProject(p)
      projectMap.set(created.name, created)
    }
  }

  const existingMaterials = await listMaterials()
  const materialMap = new Map(existingMaterials.map((m) => [m.name, m]))
  for (const m of SEED_MATERIALS) {
    if (!materialMap.has(m.name)) {
      const created = await createMaterial(m)
      materialMap.set(created.name, created)
    }
  }

  const existingSlips = await listRequisitions()
  const existingOrderSet = new Set(existingSlips.map((s) => s.order_no))

  let importedSlips = 0
  for (const slip of ALL_SEED_REQUISITIONS) {
    if (existingOrderSet.has(slip.order_no)) continue
    const proj = projectMap.get(slip.project_name)
    const items = (slip.items || []).map((it) => ({
      ...it,
      material_id: materialMap.get(it.item_name)?.id || null,
    }))

    await createRequisition({
      ...slip,
      project_id: proj?.id || null,
      approveNow: false,
      status: slip.status || 'approved',
      items,
    })
    importedSlips += 1
  }

  return {
    projectsCount: projectMap.size,
    materialsCount: materialMap.size,
    requisitionsCount: existingSlips.length + importedSlips,
    newlyImportedSlips: importedSlips,
  }
}
