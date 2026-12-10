import { describe, it, expect, beforeEach } from 'vitest'
import {
  resetLocalDatabase,
  createProject,
  createMaterial,
  listMaterials,
  listStockMovements,
  listRequisitions,
  listArchivedMonthlySummaries,
  listProjects,
  createRequisition,
  approveRequisition,
  cancelRequisition,
  reviseRequisition,
  archiveAndPurgeRequisitions,
  getAppSetting,
  getNextOrderNo,
  importSeed2569,
  exportFullBackupJson,
  ensureDefaultRebarItems,
  batchAdjustRebarStock,
  deleteRebarBatch,
  replaceRebarBatch,
  batchUpdateRebarConfig,
} from '../api.js'

if (!globalThis.localStorage || typeof globalThis.localStorage.clear !== 'function') {
  const store = new Map()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k) => (store.has(String(k)) ? store.get(String(k)) : null),
      setItem: (k, v) => store.set(String(k), String(v)),
      removeItem: (k) => store.delete(String(k)),
      clear: () => store.clear(),
    },
  })
}

describe('Dual-Mode Data Engine (Local Mode)', () => {
  beforeEach(() => {
    localStorage.clear()
    resetLocalDatabase()
  })

  it('creates pending slip without deducting stock, and approves idempotently', async () => {
    const project = await createProject({ name: 'โกดังฮาร์ดแวร์', code: 'PRJ-HW' })
    const rebar = await createMaterial({
      name: 'DB16 - 1000',
      category: 'rebar',
      unit: 'เส้น',
      weight_per_unit_kg: 15.8,
      track_stock: true,
      current_stock: 100,
      min_stock: 20,
    })

    const created = await createRequisition({
      order_no: '12-11-69-A1',
      slip_type: 'material',
      order_date: '2026-11-12',
      project_id: project.id,
      project_name: project.name,
      requester: 'ช่างเอ',
      approveNow: false,
      items: [
        {
          material_id: rebar.id,
          item_name: rebar.name,
          quantity: 10,
          unit: 'เส้น',
          weight_kg: 158,
          fulfillment_type: 'stock',
        },
        {
          material_id: rebar.id,
          item_name: rebar.name,
          quantity: 5,
          unit: 'เส้น',
          weight_kg: 79,
          fulfillment_type: 'hold_no_issue',
        },
      ],
    })

    expect(created.status).toBe('pending')
    let mats = await listMaterials()
    expect(mats.find((m) => m.id === rebar.id).current_stock).toBe(100)

    // อนุมัติครั้งแรก -> ตัดเฉพาะรายการ stock (10 เส้น), ไม่ตัด hold_no_issue (5 เส้น)
    const approved1 = await approveRequisition(created.id)
    expect(approved1.status).toBe('approved')
    mats = await listMaterials()
    expect(mats.find((m) => m.id === rebar.id).current_stock).toBe(90)

    // อนุมัติซ้ำ -> ต้อง idempotent ไม่ตัดสต๊อกเบิ้ล
    const approved2 = await approveRequisition(created.id)
    expect(approved2.status).toBe('approved')
    mats = await listMaterials()
    expect(mats.find((m) => m.id === rebar.id).current_stock).toBe(90)

    const movements = await listStockMovements(rebar.id)
    expect(movements.length).toBe(1)
    expect(movements[0].movement_type).toBe('out')
    expect(movements[0].quantity).toBe(10)
  })

  it('returns stock when cancelling an approved slip, and skips return for pending slip', async () => {
    const project = await createProject({ name: 'โกดังออโต้' })
    const mesh = await createMaterial({
      name: 'วายเมท 300x480',
      category: 'wire_mesh',
      unit: 'แผ่น',
      track_stock: true,
      current_stock: 50,
    })

    const approvedSlip = await createRequisition({
      order_no: '12-11-69-A1',
      slip_type: 'material',
      order_date: '2026-11-12',
      project_id: project.id,
      project_name: project.name,
      approveNow: true,
      items: [
        {
          material_id: mesh.id,
          item_name: mesh.name,
          quantity: 12,
          unit: 'แผ่น',
          fulfillment_type: 'stock',
        },
      ],
    })

    let mats = await listMaterials()
    expect(mats.find((m) => m.id === mesh.id).current_stock).toBe(38)

    await cancelRequisition(approvedSlip.id)
    mats = await listMaterials()
    expect(mats.find((m) => m.id === mesh.id).current_stock).toBe(50)

    const movements = await listStockMovements(mesh.id)
    expect(movements.map((m) => m.movement_type)).toContain('return_cancel')

    // ยกเลิกใบ pending -> สต๊อกไม่เปลี่ยน
    const pendingSlip = await createRequisition({
      order_no: '12-11-69-A2',
      slip_type: 'material',
      order_date: '2026-11-12',
      project_id: project.id,
      project_name: project.name,
      approveNow: false,
      items: [
        {
          material_id: mesh.id,
          item_name: mesh.name,
          quantity: 5,
          unit: 'แผ่น',
          fulfillment_type: 'stock',
        },
      ],
    })

    await cancelRequisition(pendingSlip.id)
    mats = await listMaterials()
    expect(mats.find((m) => m.id === mesh.id).current_stock).toBe(50)
  })

  it('revises an approved slip: marks original revised, returns old stock, deducts new stock', async () => {
    const project = await createProject({ name: 'สนามแบต' })
    const rebar = await createMaterial({
      name: 'DB12 - 1000',
      category: 'rebar',
      unit: 'เส้น',
      weight_per_unit_kg: 8.9,
      track_stock: true,
      current_stock: 100,
    })

    const original = await createRequisition({
      order_no: '12-11-69-A1',
      slip_type: 'material',
      order_date: '2026-11-12',
      project_id: project.id,
      project_name: project.name,
      approveNow: true,
      items: [
        {
          material_id: rebar.id,
          item_name: rebar.name,
          quantity: 20,
          unit: 'เส้น',
          weight_kg: 178,
          fulfillment_type: 'stock',
        },
      ],
    })

    const revised = await reviseRequisition(original.id, {
      order_no: '12-11-69-A2',
      approveNow: true,
      items: [
        {
          material_id: rebar.id,
          item_name: rebar.name,
          quantity: 15,
          unit: 'เส้น',
          weight_kg: 133.5,
          fulfillment_type: 'stock',
        },
      ],
    })

    expect(revised.parent_order_no).toBe('12-11-69-A1')
    expect(revised.status).toBe('approved')

    const slips = await listRequisitions()
    const oldSlip = slips.find((s) => s.id === original.id)
    expect(oldSlip.status).toBe('revised')

    // 100 - 20 (เดิม) + 20 (คืน) - 15 (ใหม่) = 85
    const mats = await listMaterials()
    expect(mats.find((m) => m.id === rebar.id).current_stock).toBe(85)
  })

  it('archives & purges old slips while preserving monthly summaries, project totals, and order counters', async () => {
    const project = await createProject({ name: 'โรงหล่อ' })
    const rebar = await createMaterial({
      name: 'DB20 - 1000',
      category: 'rebar',
      unit: 'เส้น',
      weight_per_unit_kg: 24.7,
      track_stock: true,
      current_stock: 50,
    })

    // ใบปูนอนุมัติแล้วในเดือน ม.ค. 2569 (3.5 ลบ.ม.)
    await createRequisition({
      order_no: '10-01-69-A1',
      slip_type: 'concrete',
      order_date: '2026-01-10',
      project_id: project.id,
      project_name: project.name,
      approveNow: true,
      items: [
        {
          item_name: 'ปูน 320 KSC',
          quantity: 3.5,
          unit: 'ลบ.ม.',
          fulfillment_type: 'direct_concrete',
        },
      ],
    })

    // ใบเหล็กอนุมัติแล้วในเดือน ม.ค. 2569 (247 กก.) + รายการ hold_no_issue (ไม่นับรวม)
    await createRequisition({
      order_no: '10-01-69-A2',
      slip_type: 'material',
      order_date: '2026-01-10',
      project_id: project.id,
      project_name: project.name,
      approveNow: true,
      items: [
        {
          material_id: rebar.id,
          item_name: rebar.name,
          quantity: 10,
          unit: 'เส้น',
          weight_kg: 247,
          fulfillment_type: 'stock',
        },
        {
          material_id: rebar.id,
          item_name: rebar.name,
          quantity: 5,
          unit: 'เส้น',
          weight_kg: 123.5,
          fulfillment_type: 'hold_no_issue',
        },
      ],
    })

    // ใบที่ถูกยกเลิก (ต้องไม่ถูกนับรวมในยอดปิดงวด)
    const cancelled = await createRequisition({
      order_no: '10-01-69-A3',
      slip_type: 'concrete',
      order_date: '2026-01-10',
      project_id: project.id,
      project_name: project.name,
      approveNow: true,
      items: [
        {
          item_name: 'ปูน 320 KSC',
          quantity: 10,
          unit: 'ลบ.ม.',
          fulfillment_type: 'direct_concrete',
        },
      ],
    })
    await cancelRequisition(cancelled.id)

    const result = await archiveAndPurgeRequisitions({
      beforeDate: '2026-02-01',
      periodLabel: 'ม.ค. 2569',
    })

    expect(result.purgedCount).toBe(3)
    expect(result.backupPayload.requisitions.length).toBe(3)

    // ใบเก่าถูกลบออกจากตารางออนไลน์แล้ว
    const remaining = await listRequisitions()
    expect(remaining.length).toBe(0)

    // ยอดสะสมใน projects ยังอยู่ครบ
    const projects = await listProjects()
    const updatedProject = projects.find((p) => p.id === project.id)
    expect(updatedProject.archived_concrete_m3).toBeCloseTo(3.5, 2)
    expect(updatedProject.archived_rebar_kg).toBeCloseTo(247, 2)
    expect(updatedProject.archived_slip_count).toBe(2)

    // ยอดสรุปรายเดือนถูกบันทึกไว้
    const summaries = await listArchivedMonthlySummaries()
    expect(summaries.length).toBe(2)

    // เลขที่ใบสั่งของวันที่ 10-01-69-A ต้องไม่ชน (เคยมี A1, A2, A3 -> ถัดไปต้องเป็น A4)
    const nextOrder = await getNextOrderNo({ date: '2026-01-10', series: 'A' })
    expect(nextOrder).toBe('10-01-69-A4')
  })

  it('remembers person autocomplete history and imports seed2569 cleanly', async () => {
    await createRequisition({
      order_no: '12-11-69-A1',
      slip_type: 'concrete',
      order_date: '2026-11-12',
      project_name: 'โกดังฮาร์ดแวร์',
      requester: 'เฟิร์น โรงหล่อ',
      supervisor: 'พฤทธิ์',
      approver_1: 'พฤทธิ์',
      source_dept: 'ส่งโรงหล่อ',
      approveNow: true,
      items: [
        { item_name: 'ปูน 320 KSC', quantity: 2, unit: 'ลบ.ม.', fulfillment_type: 'direct_concrete' },
      ],
    })

    const history = await getAppSetting('person_history')
    expect(history.requesters).toContain('เฟิร์น โรงหล่อ')
    expect(history.supervisors).toContain('พฤทธิ์')
    expect(history.source_depts).toContain('ส่งโรงหล่อ')

    resetLocalDatabase()
    const stats = await importSeed2569()
    expect(stats.projectsCount).toBeGreaterThanOrEqual(9)
    expect(stats.requisitionsCount).toBeGreaterThan(90)

    const backup = await exportFullBackupJson()
    expect(backup.requisitions.length).toBe(stats.requisitionsCount)
  })

  it('seeds 10 V.9 rebar items idempotently and processes quick batch in/out entries', async () => {
    const firstSeed = await ensureDefaultRebarItems()
    expect(firstSeed.created).toBe(10)

    const secondSeed = await ensureDefaultRebarItems()
    expect(secondSeed.created).toBe(0)

    const mats = await listMaterials()
    const db12 = mats.find((m) => m.sku === 'DB12-1000')
    const db16 = mats.find((m) => m.sku === 'DB16-1200')
    expect(db12).toBeDefined()
    expect(db16).toBeDefined()

    const batchIn = await batchAdjustRebarStock({
      date: '2026-12-10',
      note: 'เหล็กลงโรงหล่อรอบเช้า',
      entries: [
        { materialId: db12.id, movementType: 'in', quantity: 50 },
        { materialId: db16.id, movementType: 'in', quantity: 30 },
      ],
    })
    expect(batchIn.refNo).toBe('10122026#1')
    expect(batchIn.count).toBe(2)

    const batchOut = await batchAdjustRebarStock({
      date: '2026-12-10',
      refNo: 'PC-2026-015',
      note: 'เบิกทำแผ่น Precast',
      entries: [{ materialId: db12.id, movementType: 'out', quantity: 12 }],
    })
    expect(batchOut.refNo).toBe('PC-2026-015')

    const updatedMats = await listMaterials()
    expect(updatedMats.find((m) => m.id === db12.id).current_stock).toBe(38)
    expect(updatedMats.find((m) => m.id === db16.id).current_stock).toBe(30)

    const movs = await listStockMovements()
    expect(movs.length).toBe(3)
    expect(movs.some((m) => m.reference_order_no === 'PC-2026-015')).toBe(true)

    // แก้ไขชุด PC-2026-015 จากเบิก 12 -> เบิก 20 (คงเหลือต้องลดจาก 38 เป็น 30)
    await replaceRebarBatch({
      oldRefNo: 'PC-2026-015',
      date: '2026-12-10',
      refNo: 'PC-2026-015',
      note: 'แก้ยอดเบิก',
      entries: [{ materialId: db12.id, movementType: 'out', quantity: 20 }],
    })
    let afterEdit = await listMaterials()
    expect(afterEdit.find((m) => m.id === db12.id).current_stock).toBe(30)

    // ลบชุด PC-2026-015 ทั้งชุด (คงเหลือต้องคืนกลับเป็น 50)
    await deleteRebarBatch('PC-2026-015')
    let afterDel = await listMaterials()
    expect(afterDel.find((m) => m.id === db12.id).current_stock).toBe(50)

    // ตั้งค่าสต๊อกเริ่มต้นและจุดแจ้งเตือนแบบชุด
    await batchUpdateRebarConfig([{ id: db12.id, current_stock: 100, min_stock: 25 }])
    let afterCfg = await listMaterials()
    const db12Final = afterCfg.find((m) => m.id === db12.id)
    expect(db12Final.current_stock).toBe(100)
    expect(db12Final.min_stock).toBe(25)
  })
})
