export const REBAR_WEIGHT_PER_METER = {
  DB28: 4.833,
  DB25: 3.86,
  DB20: 2.47,
  DB16: 1.58,
  DB12: 0.89,
  RB9: 0.5,
  RB6: 0.23,
}

export const REBAR_DIAMETER_STANDARD_KG_PER_M = {
  28: 4.833,
  25: 3.86,
  20: 2.47,
  16: 1.58,
  12: 0.89,
  9: 0.5,
  6: 0.23,
}

export const REBAR_DIAMETER_EXACT_KG_PER_M = {
  25: 3.853,
  20: 2.466,
  16: 1.578,
  12: 0.888,
  9: 0.499,
  6: 0.222,
}

export const PLATE_STANDARD_WIDTH_M = 1.2
export const PLATE_STANDARD_LENGTH_M = 2.4
export const PLATE_STANDARD_AREA_M2 = 2.88

export const PLATE_FULL_SHEET_WEIGHT_KG = {
  3: 70,
  4: 92,
  4.5: 106,
  5: 117,
  6: 137.7,
  8: 187,
  9: 209.5,
  12: 278,
  15: 350,
  19: 445,
  25: 583,
}

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function resolveRebarDiameterMm(size, diameterMm) {
  if (typeof diameterMm === 'number' && Number.isFinite(diameterMm) && diameterMm > 0) {
    return diameterMm
  }
  if (typeof size === 'string') {
    const match = size.trim().match(/(\d+(?:\.\d+)?)/)
    if (match) return Number(match[1])
  }
  return null
}

/**
 * คำนวณน้ำหนักเหล็กเส้นรวม (กิโลกรัม) ตามสูตร Excel ของ SRRC
 */
export function calcRebarWeightKg({ size, diameterMm, lengthM, quantity = 1, useExact = false } = {}) {
  const len = Number(lengthM)
  const qty = Number(quantity)
  if (!Number.isFinite(len) || !Number.isFinite(qty) || len <= 0 || qty <= 0) {
    return 0
  }

  let kgPerMeter = 0
  if (!useExact && typeof size === 'string') {
    const normalized = size.trim().toUpperCase()
    if (REBAR_WEIGHT_PER_METER[normalized] !== undefined) {
      kgPerMeter = REBAR_WEIGHT_PER_METER[normalized]
    }
  }

  if (kgPerMeter === 0) {
    const mm = resolveRebarDiameterMm(size, diameterMm)
    if (mm == null) return 0
    const table = useExact ? REBAR_DIAMETER_EXACT_KG_PER_M : REBAR_DIAMETER_STANDARD_KG_PER_M
    kgPerMeter = table[mm] ?? 0
  }

  if (kgPerMeter <= 0) return 0
  return round2(kgPerMeter * len * qty)
}

/**
 * คำนวณน้ำหนักเหล็กแผ่นรวม (กิโลกรัม) เทียบจากแผ่นมาตรฐาน 1.2 x 2.4 ม. (2.88 ตร.ม.)
 */
export function calcPlateWeightKg({
  thicknessMm,
  widthM = PLATE_STANDARD_WIDTH_M,
  lengthM = PLATE_STANDARD_LENGTH_M,
  quantity = 1,
} = {}) {
  const t = Number(thicknessMm)
  const w = Number(widthM)
  const l = Number(lengthM)
  const qty = Number(quantity)
  if (
    !Number.isFinite(t) ||
    !Number.isFinite(w) ||
    !Number.isFinite(l) ||
    !Number.isFinite(qty) ||
    t <= 0 ||
    w <= 0 ||
    l <= 0 ||
    qty <= 0
  ) {
    return 0
  }

  const fullSheetKg = PLATE_FULL_SHEET_WEIGHT_KG[t]
  if (!fullSheetKg) return 0

  const kgPerSqm = fullSheetKg / PLATE_STANDARD_AREA_M2
  return round2(kgPerSqm * w * l * qty)
}
