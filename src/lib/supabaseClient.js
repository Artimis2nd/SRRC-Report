import { createClient } from '@supabase/supabase-js'

const CONFIG_STORAGE_KEY = 'srrc_supabase_config'

let cachedClient = null
let cachedKey = ''

export function getSupabaseConfig() {
  let stored = null
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(CONFIG_STORAGE_KEY) : null
    if (raw) stored = JSON.parse(raw)
  } catch {
    stored = null
  }

  const envUrl = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_SUPABASE_URL : ''
  const envKey = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_SUPABASE_ANON_KEY : ''

  const url = (stored?.url || envUrl || '').trim()
  const anonKey = (stored?.anonKey || envKey || '').trim()

  return { url, anonKey }
}

export function isSupabaseConfigured() {
  const { url, anonKey } = getSupabaseConfig()
  return Boolean(url && anonKey)
}

export function saveSupabaseConfig({ url, anonKey }) {
  const clean = {
    url: String(url || '').trim().replace(/\/+$/, ''),
    anonKey: String(anonKey || '').trim(),
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(clean))
  }
  cachedClient = null
  cachedKey = ''
  return clean
}

export function clearSupabaseConfig() {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(CONFIG_STORAGE_KEY)
  }
  cachedClient = null
  cachedKey = ''
}

export function getSupabaseClient() {
  const { url, anonKey } = getSupabaseConfig()
  if (!url || !anonKey) return null

  const signature = `${url}|${anonKey}`
  if (cachedClient && cachedKey === signature) {
    return cachedClient
  }

  cachedClient = createClient(url, anonKey)
  cachedKey = signature
  return cachedClient
}

export async function testSupabaseConnection() {
  const client = getSupabaseClient()
  if (!client) {
    return { ok: false, error: 'ยังไม่ได้ตั้งค่า Supabase URL และ Anon Key' }
  }
  const { error } = await client.from('projects').select('id').limit(1)
  if (error) {
    return { ok: false, error: error.message }
  }
  return { ok: true }
}
