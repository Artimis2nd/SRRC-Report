import { useEffect, useState } from 'react'
import { ArrowLeft, Printer } from 'lucide-react'
import { getRequisitionById } from '../lib/api.js'
import { formatThaiShortDate } from '../lib/thaiDate.js'

const TOTAL_ROWS = 12

const PURPOSE_LABELS = {
  order: 'สั่งสินค้า/คอนกรีต',
  produce_cut: 'ผลิต / ตัดเหล็ก',
  other: 'อื่นๆ',
}

function SlipHalf({ slip, isCopy }) {
  const items = slip.items || []
  const paddedRows = Array.from({ length: TOTAL_ROWS }, (_, i) => items[i] || null)

  return (
    <section className="relative bg-white border border-slate-800 p-3 text-[10.5px] leading-tight text-slate-950 overflow-hidden h-[135mm] flex flex-col justify-between">
      {/* ลายน้ำสำเนาใบเบิก */}
      {isCopy && (
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-10"
        >
          <div className="-rotate-18 border-4 border-red-500/40 text-red-500/35 px-6 py-2 rounded-lg text-3xl font-extrabold tracking-widest">
            สำเนาใบเบิก
          </div>
        </div>
      )}

      {/* หัวเอกสาร */}
      <div className="relative z-20 space-y-1.5">
        <div className="flex items-start justify-between border-b border-slate-800 pb-1.5">
          <div>
            <div className="font-bold text-[13px]">ใบขออนุมัติสินค้าเข้าหน้างาน</div>
            <div className="text-[10px] text-slate-700">
              ประเภท: {slip.slip_type === 'concrete' ? 'ใบสั่งคอนกรีต' : 'ใบเบิกวัสดุ / เหล็ก / อุปกรณ์'}
              {' • '}วัตถุประสงค์: ☑ {PURPOSE_LABELS[slip.purpose] || PURPOSE_LABELS.order}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="border border-slate-800 bg-orange-100 px-2.5 py-1 text-right">
              <div className="text-[9px] text-slate-600">เลขที่ใบสั่ง</div>
              <div className="font-bold text-[12px] text-slate-950">{slip.order_no}</div>
            </div>
            <div
              className={`border px-2 py-1 font-bold text-[11px] ${
                isCopy
                  ? 'border-red-600 text-red-700 bg-red-50'
                  : 'border-slate-800 text-slate-900 bg-slate-100'
              }`}
            >
              {isCopy ? 'สำเนา' : 'ต้นฉบับ'}
            </div>
          </div>
        </div>

        {/* ข้อมูลทั่วไป */}
        <div className="grid grid-cols-12 gap-x-2 gap-y-1 text-[10px]">
          <div className="col-span-5">
            <span className="font-semibold">โครงการ/หน้างาน:</span> {slip.project_name || '-'}
          </div>
          <div className="col-span-4">
            <span className="font-semibold">จุดใช้งาน:</span> {slip.site_detail || '-'}
          </div>
          <div className="col-span-3 text-right">
            <span className="font-semibold">วันที่สั่ง:</span> {formatThaiShortDate(slip.order_date)}
          </div>

          <div className="col-span-5">
            <span className="font-semibold">หน่วยงาน/ต้นทาง:</span> {slip.source_dept || '-'}
          </div>
          <div className="col-span-4">
            <span className="font-semibold">วันที่ใช้งาน:</span>{' '}
            {slip.use_date ? formatThaiShortDate(slip.use_date) : '-'}{' '}
            {slip.use_time ? `(${slip.use_time})` : ''}
          </div>
          <div className="col-span-3 text-right">
            <span className="font-semibold">สถานะ:</span>{' '}
            {slip.status === 'approved'
              ? 'อนุมัติแล้ว'
              : slip.status === 'cancelled'
                ? 'ยกเลิก'
                : slip.status === 'revised'
                  ? 'แก้ไขทับแล้ว'
                  : 'รออนุมัติ'}
          </div>
        </div>

        {/* ตารางรายการ 12 บรรทัดคงที่ */}
        <table className="w-full border-collapse border border-slate-800 text-[10px]">
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-slate-800 px-1 py-0.5 w-7 text-center">ลำดับ</th>
              <th className="border border-slate-800 px-1.5 py-0.5 text-left">รายการสินค้า / รายละเอียด</th>
              <th className="border border-slate-800 px-1.5 py-0.5 w-14 text-right">จำนวน</th>
              <th className="border border-slate-800 px-1.5 py-0.5 w-12 text-center">หน่วย</th>
              <th className="border border-slate-800 px-1.5 py-0.5 w-16 text-right">นน. (กก.)</th>
              <th className="border border-slate-800 px-1.5 py-0.5 w-32 text-left">หมายเหตุ</th>
            </tr>
          </thead>
          <tbody>
            {paddedRows.map((item, idx) => (
              <tr key={idx} className="h-[18px]">
                <td className="border border-slate-700 px-1 text-center text-slate-600">
                  {idx + 1}
                </td>
                <td className="border border-slate-700 px-1.5 truncate max-w-[200px]">
                  {item ? item.item_name : ''}
                </td>
                <td className="border border-slate-700 px-1.5 text-right tabular-nums">
                  {item ? item.quantity : ''}
                </td>
                <td className="border border-slate-700 px-1.5 text-center">
                  {item ? item.unit : ''}
                </td>
                <td className="border border-slate-700 px-1.5 text-right tabular-nums">
                  {item && Number(item.weight_kg) > 0 ? item.weight_kg : ''}
                </td>
                <td className="border border-slate-700 px-1.5 truncate max-w-[120px]">
                  {item
                    ? [
                        item.fulfillment_type === 'hold_no_issue' ? 'รอ/ไม่เบิก' : '',
                        item.item_note || '',
                      ]
                        .filter(Boolean)
                        .join(' ')
                    : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* หมายเหตุ & ช่องลงนาม 3 ช่อง */}
      <div className="relative z-20 space-y-1.5 pt-1">
        <div className="text-[10px] border border-slate-400 px-2 py-1 min-h-[20px]">
          <span className="font-semibold">หมายเหตุ:</span> {slip.notes || '-'}
        </div>

        <div className="grid grid-cols-3 gap-2 text-[9.5px] text-center">
          <div className="border border-slate-700 p-1.5">
            <div className="font-semibold">ผู้รับผิดชอบงาน / ผู้ควบคุมงาน</div>
            <div className="mt-3 border-b border-dotted border-slate-500 pb-0.5">
              {slip.requester || '................................'}
            </div>
            <div className="mt-0.5 text-slate-600">
              ผู้ควบคุม: {slip.supervisor || '-'}
            </div>
          </div>

          <div className="border border-slate-700 p-1.5">
            <div className="font-semibold">ผู้อนุมัติ 1 / ผู้อนุมัติ 2</div>
            <div className="mt-3 border-b border-dotted border-slate-500 pb-0.5">
              {slip.approver_1 || '................................'}
            </div>
            <div className="mt-0.5 text-slate-600">
              ผู้อนุมัติ 2: {slip.approver_2 || '-'}
            </div>
          </div>

          <div className="border border-slate-700 p-1.5">
            <div className="font-semibold">ผู้เตรียมเอกสาร</div>
            <div className="mt-3 border-b border-dotted border-slate-500 pb-0.5">
              {slip.preparer || '................................'}
            </div>
            <div className="mt-0.5 text-slate-600">
              วันที่: {formatThaiShortDate(slip.order_date)}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export default function PrintSlipPage({ slipId, offlineSlip = null, navigate }) {
  const [slip, setSlip] = useState(offlineSlip)
  const [loading, setLoading] = useState(!offlineSlip)

  useEffect(() => {
    if (offlineSlip) {
      setSlip(offlineSlip)
      setLoading(false)
      return
    }

    if (slipId === 'offline') {
      try {
        const raw = sessionStorage.getItem('srrc_backup_print_slip')
        if (raw) {
          setSlip(JSON.parse(raw))
          setLoading(false)
          return
        }
      } catch {
        // ignore
      }
    }

    let active = true
    setLoading(true)
    getRequisitionById(slipId)
      .then((res) => {
        if (active) setSlip(res)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [slipId, offlineSlip])

  if (loading) {
    return (
      <div className="p-8 text-center text-slate-500">กำลังโหลดเอกสารสำหรับพิมพ์...</div>
    )
  }

  if (!slip) {
    return (
      <div className="p-8 text-center space-y-3">
        <p className="text-slate-600">ไม่พบเอกสารใบเบิกที่ต้องการพิมพ์</p>
        <button
          type="button"
          onClick={() => navigate('/orders')}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm text-white"
        >
          <ArrowLeft className="w-4 h-4" /> กลับทะเบียนใบเบิก
        </button>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-200 print:bg-white py-4 print:py-0">
      {/* Toolbar (hidden when printing) */}
      <div className="no-print max-w-[210mm] mx-auto mb-4 px-4 sm:px-0 flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate('/orders')}
          className="inline-flex items-center gap-2 rounded-xl bg-white border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          กลับ
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2 text-sm font-semibold text-slate-950 shadow-sm hover:bg-amber-400 cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          สั่งพิมพ์ A4 (ต้นฉบับ + สำเนา)
        </button>
      </div>

      {/* A4 Page Container */}
      <div className="a4-print-sheet mx-auto w-[210mm] bg-white p-[5mm] shadow-md print:shadow-none print:p-0 print:w-full">
        <SlipHalf slip={slip} isCopy={false} />

        {/* เส้นประตัดกลางกระดาษ */}
        <div className="my-2 border-t border-dashed border-slate-500 text-center relative">
          <span className="bg-white px-2 text-[9px] text-slate-500 -top-2 relative">
            ✂ ตัดแบ่งครึ่งหน้า A4 (ด้านบนต้นฉบับ / ด้านล่างสำเนา)
          </span>
        </div>

        <SlipHalf slip={slip} isCopy={true} />
      </div>
    </div>
  )
}
