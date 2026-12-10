import { formatThaiOrderDatePrefix } from './thaiDate.js'

/**
 * สร้างเลขที่ใบสั่งถัดไปในรูปแบบ DD-MM-YY-<หมวด><ลำดับ> (เช่น 12-11-69-A1)
 * โดยเช็กทั้งเลขที่มีอยู่ในตารางออนไลน์และ lastSeq จาก daily_order_counters
 */
export function generateNextOrderNo({
  date = new Date(),
  series = 'A',
  existingOrderNos = [],
  lastSeq = 0,
} = {}) {
  const datePrefix = formatThaiOrderDatePrefix(date)
  if (!datePrefix) {
    throw new Error('Invalid date for generateNextOrderNo')
  }

  const normalizedSeries = String(series || 'A').trim().toUpperCase()
  const prefix = `${datePrefix}-${normalizedSeries}`

  let maxSeq = Number.isFinite(Number(lastSeq)) ? Math.max(0, Number(lastSeq)) : 0

  for (const orderNo of existingOrderNos) {
    if (typeof orderNo !== 'string' || !orderNo.startsWith(prefix)) continue
    const suffix = orderNo.slice(prefix.length)
    if (/^\d+$/.test(suffix)) {
      const seq = Number(suffix)
      if (seq > maxSeq) maxSeq = seq
    }
  }

  return `${prefix}${maxSeq + 1}`
}
