import { useEffect, useMemo, useState } from 'react'
import {
  Search,
  PlusCircle,
  CheckCircle2,
  Printer,
  Edit3,
  FileEdit,
  XCircle,
  Image as ImageIcon,
  X,
} from 'lucide-react'
import {
  listRequisitions,
  listProjects,
  approveRequisition,
  cancelRequisition,
} from '../lib/api.js'
import { formatThaiShortDate } from '../lib/thaiDate.js'

const STATUS_BADGES = {
  pending: { label: 'รออนุมัติ', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  approved: { label: 'อนุมัติแล้ว', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  cancelled: { label: 'ยกเลิก', cls: 'bg-rose-100 text-rose-800 border-rose-200' },
  revised: { label: 'แก้ไขทับแล้ว', cls: 'bg-slate-200 text-slate-700 border-slate-300' },
}

export default function OrdersPage({ navigate }) {
  const [loading, setLoading] = useState(true)
  const [requisitions, setRequisitions] = useState([])
  const [projects, setProjects] = useState([])

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [typeFilter, setTypeFilter] = useState('all')
  const [projectFilter, setProjectFilter] = useState('all')
  const [lightboxPhotos, setLightboxPhotos] = useState(null)

  const loadData = async () => {
    setLoading(true)
    try {
      const [reqs, projs] = await Promise.all([listRequisitions(), listProjects()])
      setRequisitions(reqs)
      setProjects(projs)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return requisitions.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false
      if (typeFilter !== 'all' && r.slip_type !== typeFilter) return false
      if (projectFilter !== 'all' && r.project_name !== projectFilter) return false
      if (!q) return true

      const inHeader =
        String(r.order_no || '').toLowerCase().includes(q) ||
        String(r.project_name || '').toLowerCase().includes(q) ||
        String(r.requester || '').toLowerCase().includes(q) ||
        String(r.notes || '').toLowerCase().includes(q)
      const inItems = (r.items || []).some((it) =>
        String(it.item_name || '').toLowerCase().includes(q),
      )
      return inHeader || inItems
    })
  }, [requisitions, search, statusFilter, typeFilter, projectFilter])

  const handleApprove = async (id) => {
    await approveRequisition(id)
    await loadData()
  }

  const handleCancel = async (slip) => {
    const msg =
      slip.status === 'approved'
        ? `ยืนยันยกเลิกใบเบิก ${slip.order_no}? (ระบบจะคืนสต๊อกที่ตัดไปแล้วอัตโนมัติ)`
        : `ยืนยันยกเลิกใบเบิก ${slip.order_no}?`
    if (!window.confirm(msg)) return
    await cancelRequisition(slip.id)
    await loadData()
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">ทะเบียนใบเบิก</h2>
          <p className="text-sm text-slate-500">
            ค้นหา อนุมัติในคลิกเดียว สร้างใบแก้ไข ยกเลิกคืนสต๊อก และสั่งพิมพ์ A4
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/new-slip')}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-sm hover:bg-amber-400 cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" />
          สร้างใบขออนุมัติใหม่
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาเลขที่ใบสั่ง, โครงการ, สินค้า..."
            className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
        >
          <option value="all">ทุกสถานะ</option>
          <option value="pending">รออนุมัติ</option>
          <option value="approved">อนุมัติแล้ว</option>
          <option value="cancelled">ยกเลิก</option>
          <option value="revised">แก้ไขทับแล้ว</option>
        </select>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
        >
          <option value="all">ทุกประเภท</option>
          <option value="concrete">ใบสั่งคอนกรีต</option>
          <option value="material">ใบเบิกวัสดุ/เหล็ก</option>
        </select>

        <select
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
        >
          <option value="all">ทุกโครงการ</option>
          {projects.map((p) => (
            <option key={p.id} value={p.name}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {/* List */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="px-4 py-3 text-left font-semibold">เลขที่ใบสั่ง</th>
                <th className="px-4 py-3 text-left font-semibold">วันที่</th>
                <th className="px-4 py-3 text-left font-semibold">ประเภท</th>
                <th className="px-4 py-3 text-left font-semibold">โครงการ / รายการ</th>
                <th className="px-4 py-3 text-left font-semibold">ผู้เบิก</th>
                <th className="px-4 py-3 text-left font-semibold">สถานะ</th>
                <th className="px-4 py-3 text-right font-semibold">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    {loading ? 'กำลังโหลดทะเบียนใบเบิก...' : 'ไม่พบรายการใบเบิก'}
                  </td>
                </tr>
              ) : (
                filtered.map((slip) => {
                  const badge = STATUS_BADGES[slip.status] || STATUS_BADGES.pending
                  const firstItems = (slip.items || [])
                    .slice(0, 2)
                    .map((it) => `${it.item_name} (${it.quantity} ${it.unit})`)
                    .join(', ')
                  const moreCount = Math.max(0, (slip.items || []).length - 2)

                  return (
                    <tr key={slip.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                        <div>{slip.order_no}</div>
                        {slip.parent_order_no && (
                          <div className="text-[11px] font-normal text-slate-400">
                            แก้จาก {slip.parent_order_no}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {formatThaiShortDate(slip.order_date)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-block text-xs px-2 py-0.5 rounded-md font-medium ${
                            slip.slip_type === 'concrete'
                              ? 'bg-sky-50 text-sky-700'
                              : 'bg-indigo-50 text-indigo-700'
                          }`}
                        >
                          {slip.slip_type === 'concrete' ? 'คอนกรีต' : 'วัสดุ/เหล็ก'}
                        </span>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <div className="font-medium text-slate-800">{slip.project_name}</div>
                        <div className="text-xs text-slate-500 truncate">
                          {firstItems}
                          {moreCount > 0 ? ` (+อีก ${moreCount})` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {slip.requester || '-'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-block text-xs px-2.5 py-0.5 rounded-full border font-medium ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {slip.photos && slip.photos.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setLightboxPhotos(slip.photos)}
                              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                              title="ดูรูปถ่ายแนบ"
                            >
                              <ImageIcon className="w-4 h-4" />
                            </button>
                          )}

                          {slip.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleApprove(slip.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 cursor-pointer"
                                title="อนุมัติและตัดสต๊อก"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                อนุมัติ
                              </button>
                              <button
                                type="button"
                                onClick={() => navigate(`/edit/${slip.id}`)}
                                className="p-1.5 rounded-lg text-amber-700 hover:bg-amber-50 cursor-pointer"
                                title="แก้ไขใบเบิก"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                            </>
                          )}

                          {slip.status === 'approved' && (
                            <button
                              type="button"
                              onClick={() => navigate(`/new-slip?revise=${slip.id}`)}
                              className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                              title="สร้างใบแก้ไข (คืนสต๊อกเดิมอัตโนมัติ)"
                            >
                              <FileEdit className="w-4 h-4" />
                            </button>
                          )}

                          {(slip.status === 'pending' || slip.status === 'approved') && (
                            <button
                              type="button"
                              onClick={() => handleCancel(slip)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="ยกเลิกใบเบิก"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => navigate(`/print/${slip.id}`)}
                            className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
                            title="พิมพ์ A4 (ต้นฉบับ + สำเนา)"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Photo Lightbox Modal */}
      {lightboxPhotos && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="font-semibold text-slate-800">รูปถ่ายแนบ ({lightboxPhotos.length})</h3>
              <button
                type="button"
                onClick={() => setLightboxPhotos(null)}
                className="p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[70vh] overflow-auto">
              {lightboxPhotos.map((src, i) => (
                <img
                  key={i}
                  src={src}
                  alt={`รูปที่ ${i + 1}`}
                  className="w-full rounded-xl border border-slate-200 object-contain max-h-80 bg-slate-50"
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
