import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { initialCount, loadEngine, search } from '../src/search'

const file = 'public/data/index.json'

// Needs collected data, so it is skipped on a fresh checkout.
describe.skipIf(!existsSync(file))('collected rulebook', () => {
  const run = (q: string) => search(loadEngine(JSON.parse(readFileSync(file, 'utf8'))), q)

  it.each([
    ['15U bat', 'A11.01'],
    ['metal bat 13U', 'A11.01'],
    ['BPF', 'A11.01'],
    ['double first base', 'A10.01'],
    ['"double first base"', 'A10.01'],
    ['A13.02', 'A13.02'],
    ['pitch count', 'A13.01'],
  ])('%s finds %s in the top 3 rules', (query, number) => {
    expect(run(query).groups.slice(0, 3).map((g) => g.hits[0].number)).toContain(number)
  })

  it('every age from 9U to 22U gets its pitch limits', () => {
    const limits: Record<number, number> = { 9: 50, 10: 75, 11: 75, 12: 85, 13: 85, 14: 95, 15: 95 }
    for (let age = 9; age <= 22; age++) {
      const limit = limits[age] ?? (age <= 18 ? 105 : 115)
      const [group] = run(`${age}U pitch count`).groups
      const shown = group.hits.slice(0, initialCount(group)).flatMap((h) => h.facts.map((f) => f.text))
      expect(shown.filter((t) => t.includes('pitches a day at most')).join(), `${age}U`).toContain(`${limit} pitches`)
    }
  })
  it('an example that names one age does not hide a rule from the others', () => {
    for (const age of ['11U', '14U', '18U']) {
      const clauses = run(`${age} pitch count`).groups[0].hits.map((h) => h.clause)
      expect(clauses).toEqual(expect.arrayContaining(['f', 'i', 'k(iv)']))
    }
  })
  it('15U bat leads to the 14U/15U clause only', () => {
    const { groups } = run('15U bat')
    expect(groups[0].hits[0]).toMatchObject({ number: 'A11.01', clause: 'b(ii)', page: 11 })
    expect(groups[0].hits.filter((h) => !h.general)).toHaveLength(1)
  })
  it('singular and plural find the same clauses', () => {
    const ids = (q: string) => run(q).groups.flatMap((g) => g.hits.map((h) => h.id)).sort()
    expect(ids('15U bats')).toEqual(ids('15U bat'))
    expect(ids('fines')).toEqual(ids('fine'))
  })
  it('"15U bat" in quotes finds nothing, as the rulebook never uses that phrase', () => {
    expect(run('"15U bat"').groups).toEqual([])
  })
})
