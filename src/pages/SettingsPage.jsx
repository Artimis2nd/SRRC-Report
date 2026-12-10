import { useEffect, useState } from 'react'
import {
  Cloud,
  HardDrive,
  Database,
  Shield,
  CheckCircle2,
  AlertCircle,
  Trash2,
} from 'lucide-react'
import {
  getSupabaseConfig,
  saveSupabaseConfig,
  clearSupabaseConfig,
  testSupabaseConnection,
} from '../lib/supabaseClient.js'
import {
  isCloudMode,
  getAppSetting,
  setAppSetting,
  importSeed2569,
  resetLocalDatabase,
} from '../lib/api.js'

export default function SettingsPage() {
  const initialCfg = getSupabaseConfig()
  const [url, setUrl] = useState(initialCfg.url)
  const [anonKey, setAnonKey] = useState(initialCfg.anonKey)
  const [connStatus, setConnStatus] = useState(null)
  const [testing, setTesting] = useState(false)

  const [pinEnabled, setPinEnabled] = useState(false)
  const [pinCode, setPinCode] = useState('')
  const [pinSavedMsg, setPinSavedMsg] = useState('')

  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState(null)

  useEffect(() => {
    getAppSetting('pin_settings', { enabled: false, pin: '' }).then((val) => {
      if (val) {
        setPinEnabled(Boolean(val.enabled))
        setPinCode(val.pin || '')
      }
    })
  }, [])

  const handleSaveSupabase = async (e) => {
    e.preventDefault()
    setTesting(true)
    setConnStatus(null)
    try {
      saveSupabaseConfig({ url, anonKey })
      const res = await testSupabaseConnection()
      setConnStatus(res)
    } finally {
      setTesting(false)
    }
  }

  const handleDisconnectSupabase = () => {
    clearSupabaseConfig()
    setUrl('')
    setAnonKey('')
    setConnStatus({ ok: false, error: 'ตัดการเชื่อมต่อแล้ว (สลับกลับเป็น Local Mode)' })
  }

  const handleSavePin = async (e) => {
    e.preventDefault()
    await setAppSetting('pin_settings', { enabled: pinEnabled, pin: pinCode.trim() })
    setPinSavedMsg('บันทึกการตั้งค่า PIN แล้ว')
    setTimeout(() => setPinSavedMsg(''), 3000)
  }

  const handleImportSeed = async () => {
    setImporting(true)
    setImportResult(null)
    try {
      const stats = await importSeed2569()
      setImportResult({ ok: true, stats })
    } catch (err) {
      setImportResult({ ok: false, error: err.message })
    } finally {
      setImporting(false)
    }
  }

  const handleResetLocal = () => {
    if (!window.confirm('ยืนยันล้างข้อมูลทั้งหมดใน Local Mode (ออฟไลน์) ของเบราว์เซอร์นี้?')) {
      return
    }
    resetLocalDatabase()
    setImportResult(null)
    window.alert('ล้างข้อมูล Local Mode เรียบร้อยแล้ว')
  }

  const cloud = isCloudMode()

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">ตั้งค่า & นำเข้าข้อมูลปี 2569</h2>
        <p className="text-sm text-slate-500">
          กำหนดค่าเชื่อมต่อ Supabase (ออนไลน์), PIN ป้องกันการลบ/ปิดงวด และนำเข้าข้อมูลตั้งต้นปี 2569
        </p>
      </div>

      {/* Supabase Settings */}
      <form
        onSubmit={handleSaveSupabase}
        className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            {cloud ? (
              <Cloud className="w-5 h-5 text-emerald-600" />
            ) : (
              <HardDrive className="w-5 h-5 text-amber-600" />
            )}
            <h3 className="font-semibold text-slate-900">การเชื่อมต่อฐานข้อมูล (Supabase)</h3>
          </div>
          <span
            className={`text-xs px-2.5 py-1 rounded-full font-medium ${
              cloud ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
            }`}
          >
            {cloud ? 'Cloud Mode' : 'Local Mode (ออฟไลน์)'}
          </span>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Supabase Project URL
            </label>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://xxxxxxxxxxxx.supabase.co"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Supabase Anon Key
            </label>
            <input
              type="password"
              value={anonKey}
              onChange={(e) => setAnonKey(e.target.value)}
              placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
        </div>

        {connStatus && (
          <div
            className={`rounded-xl px-4 py-2.5 text-sm flex items-center gap-2 ${
              connStatus.ok
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-rose-50 text-rose-800 border border-rose-200'
            }`}
          >
            {connStatus.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{connStatus.ok ? 'เชื่อมต่อ Supabase สำเร็จ!' : connStatus.error}</span>
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={testing}
            className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {testing ? 'กำลังทดสอบ...' : 'บันทึกและทดสอบการเชื่อมต่อ'}
          </button>

          {cloud && (
            <button
              type="button"
              onClick={handleDisconnectSupabase}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              สลับกลับ Local Mode
            </button>
          )}
        </div>
      </form>

      {/* PIN Settings */}
      <form
        onSubmit={handleSavePin}
        className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
      >
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Shield className="w-5 h-5 text-indigo-600" />
          <h3 className="font-semibold text-slate-900">รหัส PIN ป้องกันการปิดงวด / ล้างข้อมูล (ทางเลือก)</h3>
        </div>

        <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={pinEnabled}
            onChange={(e) => setPinEnabled(e.target.checked)}
            className="accent-indigo-600 w-4 h-4"
          />
          <span>เปิดใช้งาน PIN ก่อนกดปิดงวดล้างข้อมูลออนไลน์</span>
        </label>

        {pinEnabled && (
          <div className="max-w-xs">
            <label className="block text-xs text-slate-600 mb-1">รหัส PIN (4–6 หลัก)</label>
            <input
              type="password"
              value={pinCode}
              onChange={(e) => setPinCode(e.target.value)}
              placeholder="เช่น 1234"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        )}

        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 cursor-pointer"
          >
            บันทึก PIN
          </button>
          {pinSavedMsg && <span className="text-sm text-emerald-700">{pinSavedMsg}</span>}
        </div>
      </form>

      {/* Seed Data 2569 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Database className="w-5 h-5 text-amber-600" />
          <h3 className="font-semibold text-slate-900">นำเข้าข้อมูลใบเบิกปี 2569 (Seed Data)</h3>
        </div>

        <p className="text-sm text-slate-600">
          นำเข้าโครงการ, รายการสต๊อกตั้งต้น, ใบสั่งคอนกรีต และใบเบิกวัสดุปี 2569 (ระบบจะข้ามเลขที่ใบสั่งที่มีอยู่แล้วโดยไม่สร้างซ้ำ)
        </p>

        {importResult && (
          <div
            className={`rounded-xl px-4 py-3 text-sm ${
              importResult.ok
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-rose-50 text-rose-800 border border-rose-200'
            }`}
          >
            {importResult.ok
              ? `นำเข้าเรียบร้อย: ${importResult.stats.projectsCount} โครงการ, ${importResult.stats.materialsCount} รายการวัสดุ, เพิ่มใบเบิกใหม่ ${importResult.stats.newlyImportedSlips} ใบ (รวม ${importResult.stats.requisitionsCount} ใบ)`
              : `เกิดข้อผิดพลาด: ${importResult.error}`}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={importing}
            onClick={handleImportSeed}
            className="rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
          >
            {importing ? 'กำลังนำเข้าข้อมูล...' : 'นำเข้าข้อมูลปี 2569 (Seed Data)'}
          </button>

          {!cloud && (
            <button
              type="button"
              onClick={handleResetLocal}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              ล้างข้อมูล Local Mode
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
