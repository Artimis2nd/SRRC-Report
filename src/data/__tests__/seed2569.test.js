import { describe, it, expect } from 'vitest'
import {
  SEED_PROJECTS,
  SEED_MATERIALS,
  SEED_CONCRETE_REQUISITIONS,
  SEED_MATERIAL_REQUISITIONS,
  ALL_SEED_REQUISITIONS,
} from '../seed2569.js'

describe('seed2569 data integrity', () => {
  it('has unique order_no across all concrete and material slips', () => {
    const orderNos = ALL_SEED_REQUISITIONS.map((r) => r.order_no)
    const unique = new Set(orderNos)
    expect(unique.size).toBe(orderNos.length)
  })

  it('sums concrete slips accurately (90 slips matching 309.25 m3)', () => {
    const totalM3 = SEED_CONCRETE_REQUISITIONS.reduce(
      (sum, r) => sum + r.items.reduce((s, it) => s + it.quantity, 0),
      0,
    )
    expect(SEED_CONCRETE_REQUISITIONS.length).toBe(90)
    expect(totalM3).toBeCloseTo(309.25, 2)
  })

  it('references valid projects in every slip', () => {
    const projectNames = new Set(SEED_PROJECTS.map((p) => p.name))
    for (const slip of ALL_SEED_REQUISITIONS) {
      expect(projectNames.has(slip.project_name)).toBe(true)
    }
  })

  it('includes cancelled slips and hold_no_issue items properly', () => {
    const cancelled = SEED_MATERIAL_REQUISITIONS.filter((r) => r.status === 'cancelled')
    expect(cancelled.length).toBe(2)

    const holdSlip = SEED_MATERIAL_REQUISITIONS.find((r) => r.order_no === '13-01-69-B1')
    const holdItems = holdSlip.items.filter((it) => it.fulfillment_type === 'hold_no_issue')
    expect(holdItems.length).toBe(2)
  })

  it('has unique material names', () => {
    const names = SEED_MATERIALS.map((m) => m.name)
    expect(new Set(names).size).toBe(names.length)
  })
})
