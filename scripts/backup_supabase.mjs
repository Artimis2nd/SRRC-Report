import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

const TABLES = [
  'projects',
  'archived_monthly_summaries',
  'materials',
  'requisitions',
  'requisition_items',
  'stock_movements',
  'app_settings',
  'backup_snapshots',
]

function toCsv(rows) {
  if (!rows || rows.length === 0) return ''
  const headers = Object.keys(rows[0])
  const escapeCell = (val) => {
    const str = val === null || val === undefined ? '' : typeof val === 'object' ? JSON.stringify(val) : String(val)
    return `"${str.replace(/"/g, '""')}"`
  }
  const lines = [headers.map(escapeCell).join(',')]
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCell(row[h])).join(','))
  }
  return `\uFEFF${lines.join('\n')}`
}

async function main() {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_KEY

  if (!url || !key) {
    console.error('Missing SUPABASE_URL or SUPABASE_KEY environment variables.')
    process.exit(1)
  }

  const supabase = createClient(url, key)
  const outDir = path.resolve(process.cwd(), 'backup_output')
  fs.mkdirSync(outDir, { recursive: true })

  const stamp = new Date().toISOString().slice(0, 10)
  const fullDump = {
    schema_version: '1.0',
    exported_at: new Date().toISOString(),
    tables: {},
  }

  for (const table of TABLES) {
    const { data, error } = await supabase.from(table).select('*')
    if (error) {
      throw new Error(`Failed to export table ${table}: ${error.message}`)
    }
    const rows = data || []
    fullDump.tables[table] = rows
    fs.writeFileSync(path.join(outDir, `${table}-${stamp}.csv`), toCsv(rows), 'utf8')
    console.log(`Exported ${table}: ${rows.length} rows`)
  }

  fs.writeFileSync(
    path.join(outDir, `srrc-full-backup-${stamp}.json`),
    JSON.stringify(fullDump, null, 2),
    'utf8',
  )
  console.log(`Backup written to ${outDir}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
