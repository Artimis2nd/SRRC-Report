export const THAI_MONTHS_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
]

export const THAI_MONTHS_FULL = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
]

function parseDateParts(dateInput) {
  if (!dateInput) return null

  if (typeof dateInput === 'string') {
    const isoMatch = dateInput.trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (isoMatch) {
      return {
        year: Number(isoMatch[1]),
        month: Number(isoMatch[2]),
        day: Number(isoMatch[3]),
      }
    }
  }

  const d = dateInput instanceof Date ? dateInput : new Date(dateInput)
  if (Number.isNaN(d.getTime())) return null

  return {
    year: d.getFullYear(),
    month: d.getMonth() + 1,
    day: d.getDate(),
  }
}

/**
 * แปลงปี ค.ศ. เป็นปี พ.ศ. 2 หลัก (เช่น 2026 -> "69")
 */
export function toBuddhistYear2(ceYear) {
  const beYear = Number(ceYear) + 543
  return String(beYear % 100).padStart(2, '0')
}

/**
 * แปลงวันที่เป็นรูปแบบไทยย่อ เช่น "12 พ.ย. 69"
 */
export function formatThaiShortDate(dateInput) {
  const parts = parseDateParts(dateInput)
  if (!parts) return ''
  const monthLabel = THAI_MONTHS_SHORT[parts.month - 1]
  if (!monthLabel) return ''
  return `${parts.day} ${monthLabel} ${toBuddhistYear2(parts.year)}`
}

/**
 * แปลงวันที่เป็น prefix เลขที่ใบสั่งรูปแบบ DD-MM-YY (ปี พ.ศ. 2 หลัก) เช่น "12-11-69"
 */
export function formatThaiOrderDatePrefix(dateInput) {
  const parts = parseDateParts(dateInput)
  if (!parts) return ''
  const dd = String(parts.day).padStart(2, '0')
  const mm = String(parts.month).padStart(2, '0')
  const yy = toBuddhistYear2(parts.year)
  return `${dd}-${mm}-${yy}`
}
