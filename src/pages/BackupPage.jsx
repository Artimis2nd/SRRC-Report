import { useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import {
  Download,
  FileSpreadsheet,
  Archive,
  Upload,
  Printer,
  Search,
  AlertTriangle,
  CheckCircle2,
  History,
} from 'lucide-react'
import {
  exportFullBackupJson,
  archiveAndPurgeRequisitions,
  listBackupSnapshots,
  getAppSetting,
} from '../lib/api.js'
import { formatThaiShortDate } from '../lib/thaiDate.js'

function downloadJsonFile(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export default function BackupPage({ navigate }) {
  const [snapshots, setSnapshots] = useState([])
  const [exporting, setExporting] = useState(false)

  // Archive & Purge state
  const defaultBeforeDate = `${new Date().toISOString().slice(0, 7)}-01`
  const [beforeDate, setBeforeDate] = useState(defaultBeforeDate)
  const [periodLabel, setPeriodLabel] = useState('')
  const [pinInput, setPinInput] = useState('')
  const [pinRequired, setPinRequired] = useState(false)
  const [expectedPin, setExpectedPin] = useState('')
  const [purging, setPurging] = useState(false)
  const [purgeMessage, setPurgeMessage] = useState(null)

  // Offline Backup Viewer state
  const [viewerData, setViewerData] = useState(null)
  const [viewerSearch, setViewerSearch] = useState('')
  const [viewerError, setViewerError] = useState('')

  const loadSnapshots = async () => {
    const [snaps, pinCfg] = await Promise.all([
      listBackupSnapshots(),
      getAppSetting('pin_settings', { enabled: false, pin: '' }),
    ])
    setSnapshots(snaps)
    setPinRequired(Boolean(pinCfg?.enabled && pinCfg?.pin))
    setExpectedPin(pinCfg?.pin || '')
  }

  useEffect(() => {
    loadSnapshots()
  }, [])

  const handleExportJson = async () => {
    setExporting(true)
    try {
      const payload = await exportFullBackupJson()
      const stamp = new Date().toISOString().slice(0, 10)
      downloadJsonFile(payload, `srrc-backup-${stamp}.json`)
    } finally {
      setExporting(false)
    }
  }

  const handleExportExcel = async () => {
    setExporting(true)
    try {
      const payload = await exportFullBackupJson()
      const wb = XLSX.utils.book_new()

      const slipRows = payload.requisitions.map((r) => ({
        เลขที่ใบสั่ง: r.order_no,
        ประเภท: r.slip_type === 'concrete' ? 'คอนกรีต' : 'วัสดุ/เหล็ก',
        วันที่สั่ง: r.order_date,
        วันที่ใช้งาน: r.use_date,
        โครงการ: r.project_name,
        รายละเอียดหน้างาน: r.site_detail,
        ผู้ขอเบิก: r.requester,
        สถานะ: r.status,
        หมายเหตุ: r.notes,
      }))

      const itemRows = []
      for (const r of payload.requisitions) {
        for (const it of r.items || []) {
          itemRows.push({
            เลขที่ใบสั่ง: r.order_no,
            โครงการ: r.project_name,
            สถานะใบเบิก: r.status,
            ลำดับ: it.line_no,
            รายการ: it.item_name,
            จำนวน: it.quantity,
            หน่วย: it.unit,
            'น้ำหนัก (กก.)': it.weight_kg,
            รูปแบบการเบิก: it.fulfillment_type,
            หมายเหตุ: it.item_note,
          })
        }
      }

      const stockRows = payload.materials.map((m) => ({
        SKU: m.sku || '',
        ชื่อสินค้า: m.name,
        หมวดหมู่: m.category,
        คงเหลือ: m.current_stock,
        หน่วย: m.unit,
        ขั้นต่ำ: m.min_stock,
      }))

      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(slipRows), 'ใบเบิกทั้งหมด')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(itemRows), 'รายการสินค้า')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(stockRows), 'สต๊อกคงเหลือ')

      const stamp = new Date().toISOString().slice(0, 10)
      XLSX.writeFile(wb, `srrc-report-${stamp}.xlsx`)
    } finally {
      setExporting(false)
    }
  }

  const handleArchiveAndPurge = async (e) => {
    e.preventDefault()
    setPurgeMessage(null)

    if (pinRequired && pinInput.trim() !== expectedPin) {
      setPurgeMessage({ ok: false, text: 'รหัส PIN ไม่ถูกต้อง' })
      return
    }

    if (!beforeDate) {
      setPurgeMessage({ ok: false, text: 'กรุณาเลือกวันที่ตัดยอด' })
      return
    }

    const confirmed = window.confirm(
      `ยืนยันปิดงวดและลบใบเบิกก่อนวันที่ ${beforeDate} ออกจากฐานข้อมูลออนไลน์?\n(ระบบจะดาวน์โหลดไฟล์ Backup .json ลงเครื่องให้ก่อนลบ และเก็บยอดรวมสะสมไว้ในระบบ)`,
    )
    if (!confirmed) return

    setPurging(true)
    try {
      const res = await archiveAndPurgeRequisitions({
        beforeDate,
        periodLabel: periodLabel.trim() || `ก่อน ${beforeDate}`,
      })
      downloadJsonFile(
        res.backupPayload,
        `srrc-archive-${beforeDate}.json`,
      )
      setPurgeMessage({
        ok: true,
        text: `ปิดงวดสำเร็จ: ย้ายและลบใบเบิกเก่า ${res.purgedCount} ใบ พร้อมดาวน์โหลดไฟล์สำรองแล้ว`,
      })
      setPinInput('')
      await loadSnapshots()
    } catch (err) {
      setPurgeMessage({ ok: false, text: err.message || 'เกิดข้อผิดพลาดระหว่างปิดงวด' })
    } finally {
      setPurging(false)
    }
  }

  const handleUploadBackupFile = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setViewerError('')
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      if (!Array.isArray(parsed.requisitions)) {
        throw new Error('ไฟล์ JSON นี้ไม่มีข้อมูล requisitions ที่ถูกต้อง')
      }
      setViewerData(parsed)
    } catch (err) {
      setViewerError(err.message || 'ไม่สามารถอ่านไฟล์ JSON ได้')
      setViewerData(null)
    } finally {
      e.target.value = ''
    }
  }

  const filteredViewerSlips = useMemo(() => {
    if (!viewerData?.requisitions) return []
    const q = viewerSearch.trim().toLowerCase()
    if (!q) return viewerData.requisitions
    return viewerData.requisitions.filter(
      (r) =>
        String(r.order_no || '').toLowerCase().includes(q) ||
        String(r.project_name || '').toLowerCase().includes(q) ||
        String(r.requester || '').toLowerCase().includes(q),
    )
  }, [viewerData, viewerSearch])

  const handlePrintFromBackup = (slip) => {
    sessionStorage.setItem('srrc_backup_print_slip', JSON.stringify(slip))
    navigate('/print/offline')
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">ศูนย์ Backup, ปิดงวด & ตรวจสอบย้อนหลัง</h2>
        <p className="text-sm text-slate-500">
          สำรองข้อมูลเป็น JSON/Excel, ปิดงวดล้างข้อมูลเก่าออกจากออนไลน์ และเปิดดูไฟล์ Backup ย้อนหลังเพื่อพิมพ์ A4 ซ้ำ
        </p>
      </div>

      {/* Export Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-4">
          <div>
            <h3 className="font-semibold text-slate-900">สำรองข้อมูลเต็มรูปแบบ (.JSON)</h3>
            <p className="text-xs text-slate-500 mt-1">
              เก็บข้อมูลทุกตาราง (โครงการ, สต๊อก, ใบเบิก, ประวัติเคลื่อนไหว, ยอดปิดงวด) สำหรับเปิดดูใน Backup Viewer
            </p>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportJson}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            ดาวน์โหลด Backup (.json)
          </button>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-4">
          <div>
            <h3 className="font-semibold text-slate-900">ส่งออกรายงาน Excel (.XLSX)</h3>
            <p className="text-xs text-slate-500 mt-1">
              รวม 3 ชีต: ทะเบียนใบเบิกทั้งหมด, รายการสินค้าในใบเบิก และยอดสต๊อกคงเหลือ
            </p>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportExcel}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            ดาวน์โหลดรายงาน (.xlsx)
          </button>
        </div>
      </div>

      {/* Archive & Purge */}
      <form
        onSubmit={handleArchiveAndPurge}
        className="bg-white rounded-2xl border border-amber-200 p-5 shadow-sm space-y-4"
      >
        <div className="flex items-start gap-3">
          <Archive className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-semibold text-slate-900">ปิดงวด & ล้างใบเบิกเก่าออกจากออนไลน์ (Archive & Purge)</h3>
            <p className="text-xs text-slate-600 mt-0.5">
              ระบบจะบังคับดาวน์โหลดไฟล์ `.json` สำรองลงเครื่องก่อน และรวมยอดสรุปรายเดือน/โครงการเก็บไว้ในระบบตลอดไป
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-slate-600 mb-1">ลบใบเบิกที่สั่งก่อนวันที่ *</label>
            <input
              type="date"
              required
              value={beforeDate}
              onChange={(e) => setBeforeDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">ป้ายชื่องวด (เช่น ม.ค.–มิ.ย. 69)</label>
            <input
              type="text"
              value={periodLabel}
              onChange={(e) => setPeriodLabel(e.target.value)}
              placeholder="เช่น ปิดงวดไตรมาส 1/69"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          {pinRequired && (
            <div>
              <label className="block text-xs text-slate-600 mb-1">รหัส PIN ยืนยัน *</label>
              <input
                type="password"
                required
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="กรอก PIN"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          )}
        </div>

        {purgeMessage && (
          <div
            className={`rounded-xl px-4 py-2.5 text-sm flex items-center gap-2 ${
              purgeMessage.ok
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-rose-50 text-rose-800 border border-rose-200'
            }`}
          >
            {purgeMessage.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{purgeMessage.text}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={purging}
          className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
        >
          <Archive className="w-4 h-4" />
          {purging ? 'กำลังปิดงวดและสำรองข้อมูล...' : 'สำรองข้อมูลและปิดงวดล้างรายการเก่า'}
        </button>
      </form>

      {/* Offline Backup Viewer */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-semibold text-slate-900">Offline Backup Viewer (เปิดดูไฟล์สำรองย้อนหลัง)</h3>
            <p className="text-xs text-slate-500">
              เลือกไฟล์ `.json` ที่เคยสำรองไว้เพื่อตรวจสอบรายการและสั่งพิมพ์ A4 ซ้ำได้ทันทีโดยไม่ต้องอัปโหลดกลับขึ้นฐานข้อมูล
            </p>
          </div>
          <label className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 cursor-pointer shrink-0">
            <Upload className="w-4 h-4" />
            <span>เปิดไฟล์ .JSON</span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleUploadBackupFile}
              className="hidden"
            />
          </label>
        </div>

        {viewerError && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-sm text-rose-800">
            {viewerError}
          </div>
        )}

        {viewerData && (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600 bg-slate-50 rounded-xl px-3.5 py-2.5">
              <span>
                ไฟล์ส่งออกเมื่อ: <strong>{new Date(viewerData.exported_at).toLocaleString('th-TH')}</strong>
                {' • '}จำนวนใบเบิกทั้งหมด: <strong>{viewerData.requisitions.length} ใบ</strong>
              </span>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={viewerSearch}
                  onChange={(e) => setViewerSearch(e.target.value)}
                  placeholder="ค้นหาเลขที่ใบสั่ง / โครงการ..."
                  className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 py-1 text-xs"
                />
              </div>
            </div>

            <div className="overflow-x-auto max-h-80 overflow-y-auto border border-slate-200 rounded-xl">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="px-3 py-2 text-left">เลขที่ใบสั่ง</th>
                    <th className="px-3 py-2 text-left">วันที่</th>
                    <th className="px-3 py-2 text-left">โครงการ</th>
                    <th className="px-3 py-2 text-left">สถานะ</th>
                    <th className="px-3 py-2 text-right">พิมพ์ A4</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredViewerSlips.map((slip) => (
                    <tr key={slip.id || slip.order_no} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-medium">{slip.order_no}</td>
                      <td className="px-3 py-2 text-slate-600">{formatThaiShortDate(slip.order_date)}</td>
                      <td className="px-3 py-2 text-slate-700">{slip.project_name}</td>
                      <td className="px-3 py-2 text-xs text-slate-500">{slip.status}</td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => handlePrintFromBackup(slip)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" /> พิมพ์
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Snapshots History */}
      {snapshots.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-slate-800 font-semibold">
            <History className="w-4 h-4" />
            <h3>ประวัติการปิดงวด / Backup</h3>
          </div>
          <div className="space-y-2 text-sm">
            {snapshots.map((snap) => (
              <div
                key={snap.id}
                className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-slate-800">{snap.period_label}</span>
                  <span className="text-slate-500 ml-2">({snap.record_count} รายการ)</span>
                </div>
                <span className="text-slate-400">
                  {new Date(snap.created_at).toLocaleString('th-TH')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
