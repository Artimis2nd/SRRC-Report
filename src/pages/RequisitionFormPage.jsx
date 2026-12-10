import { useEffect, useMemo, useState } from 'react'
import {
  Plus,
  Trash2,
  CheckCircle2,
  Clock,
  Camera,
  ArrowLeft,
  Calculator,
  AlertCircle,
} from 'lucide-react'
import ComboboxInput from '../components/ComboboxInput.jsx'
import {
  listProjects,
  listMaterials,
  getAppSetting,
  getNextOrderNo,
  getRequisitionById,
  createRequisition,
  updateRequisition,
  reviseRequisition,
  uploadSlipPhoto,
} from '../lib/api.js'
import { calcRebarWeightKg } from '../lib/steelCalc.js'

const FULFILLMENT_LABELS = {
  stock: 'เบิกจากสต๊อก (ตัดคลัง)',
  purchase_new: 'สั่งซื้อใหม่ (ไม่ตัดคลัง)',
  direct_concrete: 'ปูนส่งตรงหน้างาน',
  hold_no_issue: 'รอ/ไม่เบิก (ไม่นับยอด)',
}

function emptyItem(slipType) {
  return {
    material_id: '',
    item_name: slipType === 'concrete' ? 'ปูน 320 KSC' : '',
    quantity: 1,
    unit: slipType === 'concrete' ? 'ลบ.ม.' : 'เส้น',
    weight_kg: 0,
    fulfillment_type: slipType === 'concrete' ? 'direct_concrete' : 'stock',
    use_date: '',
    item_note: '',
  }
}

export default function RequisitionFormPage({ editId = null, reviseFromId = null, navigate }) {
  const todayIso = new Date().toISOString().slice(0, 10)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const [projects, setProjects] = useState([])
  const [materials, setMaterials] = useState([])
  const [personHistory, setPersonHistory] = useState({
    requesters: [],
    supervisors: [],
    approvers: [],
    preparers: [],
    source_depts: [],
  })

  const [series, setSeries] = useState('A')
  const [orderNo, setOrderNo] = useState('')
  const [orderNoManual, setOrderNoManual] = useState(false)
  const [slipType, setSlipType] = useState('concrete')
  const [orderDate, setOrderDate] = useState(todayIso)
  const [useDate, setUseDate] = useState(todayIso)
  const [useTime, setUseTime] = useState('8.00 น.')
  const [purpose, setPurpose] = useState('order')
  const [sourceDept, setSourceDept] = useState('ส่งโรงหล่อ')
  const [projectName, setProjectName] = useState('')
  const [siteDetail, setSiteDetail] = useState('')
  const [requester, setRequester] = useState('')
  const [supervisor, setSupervisor] = useState('')
  const [approver1, setApprover1] = useState('')
  const [approver2, setApprover2] = useState('')
  const [preparer, setPreparer] = useState('')
  const [notes, setNotes] = useState('')
  const [photos, setPhotos] = useState([])
  const [items, setItems] = useState([emptyItem('concrete')])
  const [originalOrderNo, setOriginalOrderNo] = useState('')

  useEffect(() => {
    let active = true
    async function init() {
      setLoading(true)
      try {
        const [projs, mats, history] = await Promise.all([
          listProjects(),
          listMaterials(),
          getAppSetting('person_history', null),
        ])
        if (!active) return

        setProjects(projs)
        setMaterials(mats)
        if (history) setPersonHistory(history)

        const targetId = editId || reviseFromId
        if (targetId) {
          const existing = await getRequisitionById(targetId)
          if (existing && active) {
            setSlipType(existing.slip_type || 'material')
            setOrderDate(existing.order_date || todayIso)
            setUseDate(existing.use_date || existing.order_date || todayIso)
            setUseTime(existing.use_time || '')
            setPurpose(existing.purpose || 'order')
            setSourceDept(existing.source_dept || '')
            setProjectName(existing.project_name || '')
            setSiteDetail(existing.site_detail || '')
            setRequester(existing.requester || '')
            setSupervisor(existing.supervisor || '')
            setApprover1(existing.approver_1 || '')
            setApprover2(existing.approver_2 || '')
            setPreparer(existing.preparer || '')
            setNotes(existing.notes || '')
            setPhotos(Array.isArray(existing.photos) ? existing.photos : [])
            setItems(
              existing.items && existing.items.length > 0
                ? existing.items.map((it) => ({
                    material_id: it.material_id || '',
                    item_name: it.item_name || '',
                    quantity: it.quantity ?? 1,
                    unit: it.unit || 'ชิ้น',
                    weight_kg: it.weight_kg ?? 0,
                    fulfillment_type: it.fulfillment_type || 'stock',
                    use_date: it.use_date || '',
                    item_note: it.item_note || '',
                  }))
                : [emptyItem(existing.slip_type || 'material')],
            )

            if (editId) {
              setOrderNo(existing.order_no)
              setOrderNoManual(true)
            } else if (reviseFromId) {
              setOriginalOrderNo(existing.order_no)
              const nextNo = await getNextOrderNo({ date: existing.order_date || todayIso, series: 'A' })
              if (active) setOrderNo(nextNo)
            }
          }
        } else {
          if (projs.length > 0) setProjectName(projs[0].name)
          const nextNo = await getNextOrderNo({ date: todayIso, series: 'A' })
          if (active) setOrderNo(nextNo)
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    init()
    return () => {
      active = false
    }
  }, [editId, reviseFromId])

  useEffect(() => {
    if (editId || orderNoManual || !orderDate) return
    let active = true
    getNextOrderNo({ date: orderDate, series }).then((no) => {
      if (active) setOrderNo(no)
    })
    return () => {
      active = false
    }
  }, [orderDate, series, editId, orderNoManual])

  const materialMap = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials])

  const handleSlipTypeChange = (nextType) => {
    setSlipType(nextType)
    if (!editId && !reviseFromId) {
      setItems([emptyItem(nextType)])
      setSourceDept(nextType === 'concrete' ? 'ส่งโรงหล่อ' : 'คลังสินค้า')
    }
  }

  const updateItem = (idx, patch) => {
    setItems((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row
        const next = { ...row, ...patch }

        if (patch.material_id !== undefined && patch.material_id) {
          const mat = materialMap.get(patch.material_id)
          if (mat) {
            next.item_name = mat.name
            next.unit = mat.unit || next.unit
            if (mat.category === 'concrete') {
              next.fulfillment_type = 'direct_concrete'
            }
          }
        }

        // คำนวณน้ำหนักเหล็กอัตโนมัติเมื่อเลือกวัสดุที่มีน้ำหนักต่อหน่วยหรือขนาดเหล็ก
        if (patch.material_id !== undefined || patch.quantity !== undefined) {
          const mat = materialMap.get(next.material_id)
          const qty = Number(next.quantity || 0)
          if (mat) {
            if (mat.weight_per_unit_kg) {
              next.weight_kg = Math.round(Number(mat.weight_per_unit_kg) * qty * 100) / 100
            } else if (mat.category === 'rebar' && mat.diameter_mm && mat.length_m) {
              next.weight_kg = calcRebarWeightKg({
                diameterMm: Number(mat.diameter_mm),
                lengthM: Number(mat.length_m),
                quantity: qty,
              })
            }
          }
        }
        return next
      }),
    )
  }

  const handlePhotoUpload = async (e) => {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return
    setUploadingPhoto(true)
    setErrorMsg('')
    try {
      const uploaded = []
      for (const file of files) {
        const url = await uploadSlipPhoto(file, orderNo || 'slip')
        if (url) uploaded.push(url)
      }
      setPhotos((prev) => [...prev, ...uploaded])
    } catch (err) {
      setErrorMsg(`อัปโหลดรูปไม่สำเร็จ: ${err.message}`)
    } finally {
      setUploadingPhoto(false)
      e.target.value = ''
    }
  }

  const handleSubmit = async (approveNow) => {
    setErrorMsg('')
    if (!orderNo.trim()) {
      setErrorMsg('กรุณาระบุเลขที่ใบสั่ง')
      return
    }
    if (!projectName.trim()) {
      setErrorMsg('กรุณาระบุโครงการ / หน้างาน')
      return
    }
    const validItems = items.filter((it) => String(it.item_name || '').trim() !== '')
    if (validItems.length === 0) {
      setErrorMsg('กรุณากรอกรายการสินค้าอย่างน้อย 1 รายการ')
      return
    }

    setSaving(true)
    try {
      const proj = projects.find((p) => p.name === projectName.trim())
      const payload = {
        order_no: orderNo.trim(),
        slip_type: slipType,
        order_date: orderDate,
        use_date: useDate || orderDate,
        use_time: useTime,
        purpose,
        source_dept: sourceDept,
        project_id: proj?.id || null,
        project_name: projectName.trim(),
        site_detail: siteDetail,
        requester,
        supervisor,
        approver_1: approver1,
        approver_2: approver2,
        preparer,
        notes,
        photos,
        approveNow,
        items: validItems,
      }

      if (editId) {
        await updateRequisition(editId, payload)
      } else if (reviseFromId) {
        await reviseRequisition(reviseFromId, payload)
      } else {
        await createRequisition(payload)
      }
      navigate('/orders')
    } catch (err) {
      setErrorMsg(err.message || 'เกิดข้อผิดพลาดในการบันทึกใบเบิก')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500">
        กำลังโหลดข้อมูลฟอร์ม...
      </div>
    )
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/orders')}
            className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {editId
                ? `แก้ไขใบขออนุมัติ (${orderNo})`
                : reviseFromId
                  ? `สร้างใบแก้ไขจาก ${originalOrderNo}`
                  : 'สร้างใบขออนุมัติสินค้าเข้าหน้างาน'}
            </h2>
            <p className="text-xs text-slate-500">
              รองรับทั้งใบสั่งคอนกรีตและใบเบิกวัสดุ/เหล็ก พร้อมตัดสต๊อกอัตโนมัติเมื่ออนุมัติ
            </p>
          </div>
        </div>

        {/* Slip Type Switcher */}
        <div className="inline-flex rounded-xl bg-slate-200/70 p-1">
          <button
            type="button"
            onClick={() => handleSlipTypeChange('concrete')}
            className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition cursor-pointer ${
              slipType === 'concrete'
                ? 'bg-white text-sky-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ใบสั่งคอนกรีต
          </button>
          <button
            type="button"
            onClick={() => handleSlipTypeChange('material')}
            className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition cursor-pointer ${
              slipType === 'material'
                ? 'bg-white text-amber-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ใบเบิกวัสดุ / เหล็ก
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Section 1: Header Info */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
        <h3 className="font-semibold text-slate-800 border-b border-slate-100 pb-2">
          ข้อมูลหัวเอกสาร
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              เลขที่ใบสั่ง *
            </label>
            <div className="flex gap-1.5">
              {!editId && (
                <select
                  value={series}
                  onChange={(e) => {
                    setSeries(e.target.value)
                    setOrderNoManual(false)
                  }}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-sm font-medium"
                  title="หมวดเลขที่ใบสั่ง"
                >
                  <option value="A">A</option>
                  <option value="B">B</option>
                </select>
              )}
              <input
                type="text"
                value={orderNo}
                onChange={(e) => {
                  setOrderNo(e.target.value)
                  setOrderNoManual(true)
                }}
                className="w-full rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2 text-sm font-semibold text-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">วันที่สั่ง *</label>
            <input
              type="date"
              value={orderDate}
              onChange={(e) => setOrderDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">วันที่ใช้งาน</label>
            <input
              type="date"
              value={useDate}
              onChange={(e) => setUseDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">เวลาใช้งาน</label>
            <input
              type="text"
              value={useTime}
              onChange={(e) => setUseTime(e.target.value)}
              placeholder="เช่น 8.00 น."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              โครงการ / หน้างาน *
            </label>
            <ComboboxInput
              value={projectName}
              onChange={setProjectName}
              options={projects.map((p) => p.name)}
              placeholder="เลือกหรือพิมพ์ชื่อโครงการ"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              รายละเอียดหน้างาน / จุดเท
            </label>
            <input
              type="text"
              value={siteDetail}
              onChange={(e) => setSiteDetail(e.target.value)}
              placeholder="เช่น โกดังฮาร์ดแวร์ + ออโต้"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              หน่วยงาน / ต้นทาง
            </label>
            <ComboboxInput
              value={sourceDept}
              onChange={setSourceDept}
              options={['ส่งโรงหล่อ', 'คลังสินค้า', 'จัดซื้อ', ...(personHistory.source_depts || [])]}
              placeholder="เช่น ส่งโรงหล่อ"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-1 text-sm">
          <span className="text-xs font-medium text-slate-600">วัตถุประสงค์:</span>
          {[
            { id: 'order', label: 'สั่งสินค้า/ปูน' },
            { id: 'produce_cut', label: 'ผลิต / ตัดเหล็ก' },
            { id: 'other', label: 'อื่นๆ' },
          ].map((opt) => (
            <label key={opt.id} className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="purpose"
                checked={purpose === opt.id}
                onChange={() => setPurpose(opt.id)}
                className="accent-amber-600"
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Section 2: Items Table */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <div>
            <h3 className="font-semibold text-slate-800">รายการสินค้า / วัสดุ</h3>
            <p className="text-xs text-slate-500">
              แบบฟอร์มพิมพ์ A4 รองรับตาราง 12 บรรทัด (คำนวณน้ำหนักเหล็กอัตโนมัติ)
            </p>
          </div>
          <button
            type="button"
            onClick={() => setItems((prev) => [...prev, emptyItem(slipType)])}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            เพิ่มรายการ
          </button>
        </div>

        <div className="space-y-3">
          {items.map((item, idx) => {
            const selectedMat = materialMap.get(item.material_id)
            return (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-3"
              >
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className="md:col-span-4">
                    <label className="block text-xs text-slate-500 mb-1">
                      #{idx + 1} เลือกจากคลังสินค้า (ถ้ามี)
                    </label>
                    <select
                      value={item.material_id}
                      onChange={(e) => updateItem(idx, { material_id: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                    >
                      <option value="">-- พิมพ์ชื่อรายการเอง --</option>
                      {materials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} {m.track_stock ? `(คงเหลือ ${m.current_stock} ${m.unit})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-4">
                    <label className="block text-xs text-slate-500 mb-1">ชื่อรายการ *</label>
                    <input
                      type="text"
                      value={item.item_name}
                      onChange={(e) => updateItem(idx, { item_name: e.target.value })}
                      placeholder="ระบุชื่อสินค้า / ปูน"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs text-slate-500 mb-1">จำนวน</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={item.quantity}
                      onChange={(e) => updateItem(idx, { quantity: Number(e.target.value) })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-right"
                    />
                  </div>

                  <div className="md:col-span-2 flex gap-2">
                    <div className="flex-1">
                      <label className="block text-xs text-slate-500 mb-1">หน่วย</label>
                      <input
                        type="text"
                        value={item.unit}
                        onChange={(e) => updateItem(idx, { unit: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                      />
                    </div>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="mt-5 p-2 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                        title="ลบรายการ"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                  <div className="md:col-span-4">
                    <label className="block text-xs text-slate-500 mb-1">รูปแบบการเบิก</label>
                    <select
                      value={item.fulfillment_type}
                      onChange={(e) => updateItem(idx, { fulfillment_type: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      {Object.entries(FULFILLMENT_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-3">
                    <label className="flex items-center gap-1 text-xs text-slate-500 mb-1">
                      <Calculator className="w-3 h-3" /> น้ำหนักรวม (กก.)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={item.weight_kg}
                      onChange={(e) => updateItem(idx, { weight_kg: Number(e.target.value) })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-right"
                    />
                  </div>

                  <div className="md:col-span-5">
                    <label className="block text-xs text-slate-500 mb-1">หมายเหตุรายการ</label>
                    <input
                      type="text"
                      value={item.item_note}
                      onChange={(e) => updateItem(idx, { item_note: e.target.value })}
                      placeholder="เช่น ส่งหน้างาน, เสา 2 ต้น"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>

                {selectedMat && selectedMat.track_stock && item.fulfillment_type === 'stock' && (
                  <div className="text-xs text-slate-600">
                    สต๊อกคงเหลือปัจจุบัน:{' '}
                    <span
                      className={`font-semibold ${
                        Number(selectedMat.current_stock) < Number(item.quantity)
                          ? 'text-rose-600'
                          : 'text-emerald-700'
                      }`}
                    >
                      {selectedMat.current_stock} {selectedMat.unit}
                    </span>
                    {Number(selectedMat.current_stock) < Number(item.quantity) && (
                      <span className="ml-2 text-rose-600">(จำนวนเบิกมากกว่าสต๊อกคงเหลือ)</span>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Section 3: Personnel, Notes & Photos */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
        <h3 className="font-semibold text-slate-800 border-b border-slate-100 pb-2">
          ผู้รับผิดชอบ หมายเหตุ และรูปถ่ายแนบ
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs text-slate-500 mb-1">ผู้รับผิดชอบงาน / ผู้เบิก</label>
            <ComboboxInput
              value={requester}
              onChange={setRequester}
              options={personHistory.requesters}
              placeholder="พิมพ์ชื่อ"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">ผู้ควบคุมงาน</label>
            <ComboboxInput
              value={supervisor}
              onChange={setSupervisor}
              options={personHistory.supervisors}
              placeholder="พิมพ์ชื่อ"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">ผู้อนุมัติ 1</label>
            <ComboboxInput
              value={approver1}
              onChange={setApprover1}
              options={personHistory.approvers}
              placeholder="พิมพ์ชื่อ"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">ผู้อนุมัติ 2</label>
            <ComboboxInput
              value={approver2}
              onChange={setApprover2}
              options={personHistory.approvers}
              placeholder="พิมพ์ชื่อ"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">ผู้เตรียมเอกสาร</label>
            <ComboboxInput
              value={preparer}
              onChange={setPreparer}
              options={personHistory.preparers}
              placeholder="พิมพ์ชื่อ"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs text-slate-500 mb-1">หมายเหตุเพิ่มเติม (แสดงในใบพิมพ์)</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="เช่น ขอปูนเข้าโรงหล่อ: เสา-2ต้น, คาน-4คาน"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-500 mb-1.5">รูปถ่ายหน้างาน / บิลแนบ</label>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
              <Camera className="w-4 h-4 text-slate-500" />
              <span>{uploadingPhoto ? 'กำลังบีบอัด/อัปโหลด...' : 'เพิ่มรูปถ่าย'}</span>
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handlePhotoUpload}
                className="hidden"
                disabled={uploadingPhoto}
              />
            </label>

            {photos.map((src, i) => (
              <div key={i} className="relative w-16 h-16 rounded-lg overflow-hidden border border-slate-200">
                <img src={src} alt={`แนบ ${i + 1}`} className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => setPhotos((prev) => prev.filter((_, idx) => idx !== i))}
                  className="absolute top-0.5 right-0.5 bg-slate-900/75 text-white rounded-full p-0.5 text-[10px] leading-none"
                  title="ลบรูป"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-col sm:flex-row justify-end gap-3 pb-8">
        <button
          type="button"
          disabled={saving}
          onClick={() => handleSubmit(false)}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
        >
          <Clock className="w-4 h-4 text-amber-600" />
          {editId ? 'บันทึกการแก้ไข (รออนุมัติ)' : 'บันทึกรออนุมัติ (ยังไม่ตัดสต๊อก)'}
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={() => handleSubmit(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
        >
          <CheckCircle2 className="w-4 h-4" />
          บันทึกและอนุมัติทันที (ตัดสต๊อกเลย)
        </button>
      </div>
    </div>
  )
}
