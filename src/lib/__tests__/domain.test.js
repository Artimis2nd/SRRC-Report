import { describe, it, expect } from 'vitest'
import { calcRebarWeightKg, calcPlateWeightKg } from '../steelCalc.js'
import { formatThaiShortDate, toBuddhistYear2 } from '../thaiDate.js'
import { generateNextOrderNo } from '../orderNumber.js'

describe('steelCalc', () => {
  it('calculates rebar weight using standard Excel factors', () => {
    // DB20 ยาว 10 ม. จำนวน 5 เส้น = 2.47 * 10 * 5 = 123.5 กก.
    expect(calcRebarWeightKg({ size: 'DB20', lengthM: 10, quantity: 5 })).toBe(123.5)
    // DB12 ยาว 12 ม. จำนวน 10 เส้น = 0.89 * 12 * 10 = 106.8 กก.
    expect(calcRebarWeightKg({ size: 'DB12', lengthM: 12, quantity: 10 })).toBe(106.8)
    // RB6 ยาว 10 ม. จำนวน 20 เส้น = 0.23 * 10 * 20 = 46 กก.
    expect(calcRebarWeightKg({ diameterMm: 6, lengthM: 10, quantity: 20 })).toBe(46)
  })

  it('calculates rebar weight using exact factors when requested', () => {
    // Ø16 ยาว 10 ม. จำนวน 1 เส้น = 1.578 * 10 * 1 = 15.78 กก.
    expect(calcRebarWeightKg({ size: 'DB16', lengthM: 10, quantity: 1, useExact: true })).toBe(15.78)
  })

  it('calculates steel plate weight for full sheets and custom dimensions', () => {
    // แผ่นเต็ม 1.2 x 2.4 ม. หนา 6 มม. 2 แผ่น = 137.7 * 2 = 275.4 กก.
    expect(calcPlateWeightKg({ thicknessMm: 6, widthM: 1.2, lengthM: 2.4, quantity: 2 })).toBe(275.4)
    // ครึ่งแผ่น 1.2 x 1.2 ม. หนา 12 มม. 1 แผ่น = 278 / 2 = 139 กก.
    expect(calcPlateWeightKg({ thicknessMm: 12, widthM: 1.2, lengthM: 1.2, quantity: 1 })).toBe(139)
  })

  it('returns 0 for invalid or non-positive inputs', () => {
    expect(calcRebarWeightKg({ size: 'UNKNOWN', lengthM: 10, quantity: 1 })).toBe(0)
    expect(calcRebarWeightKg({ size: 'DB12', lengthM: 0, quantity: 5 })).toBe(0)
    expect(calcPlateWeightKg({ thicknessMm: 99, widthM: 1.2, lengthM: 2.4, quantity: 1 })).toBe(0)
  })
})

describe('thaiDate', () => {
  it('converts CE year to 2-digit Buddhist Era year', () => {
    expect(toBuddhistYear2(2026)).toBe('69')
    expect(toBuddhistYear2(2025)).toBe('68')
  })

  it('formats ISO date string to Thai short date', () => {
    expect(formatThaiShortDate('2026-11-12')).toBe('12 พ.ย. 69')
    expect(formatThaiShortDate('2026-01-06')).toBe('6 ม.ค. 69')
  })
})

describe('orderNumber', () => {
  it('generates first order number for a day and series', () => {
    expect(
      generateNextOrderNo({ date: '2026-11-12', series: 'A', existingOrderNos: [] }),
    ).toBe('12-11-69-A1')
    expect(
      generateNextOrderNo({ date: '2026-11-12', series: 'B', existingOrderNos: [] }),
    ).toBe('12-11-69-B1')
  })

  it('increments based on existing order numbers of the same day and series', () => {
    const existing = ['12-11-69-A1', '12-11-69-A2', '12-11-69-B1', '11-11-69-A5']
    expect(
      generateNextOrderNo({ date: '2026-11-12', series: 'A', existingOrderNos: existing }),
    ).toBe('12-11-69-A3')
    expect(
      generateNextOrderNo({ date: '2026-11-12', series: 'B', existingOrderNos: existing }),
    ).toBe('12-11-69-B2')
  })

  it('respects lastSeq from daily_order_counters after archive/purge', () => {
    expect(
      generateNextOrderNo({
        date: '2026-11-12',
        series: 'A',
        existingOrderNos: [],
        lastSeq: 4,
      }),
    ).toBe('12-11-69-A5')
  })
})
