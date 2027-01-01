import { describe, expect, it } from 'vitest'
import {
  buildData, buildStatus, excerpt, EXCERPT_CAP, type Fact, findLeaks, groupAges, type SourceDocument, sourceHash, staleFacts,
} from '../scripts/public-data'
import { byIds, loadEngine, search } from '../src/search'

// Invented text, not real rules.
const clause = (label: string | null, text: string, divisions: string[] = [], context = '') => ({
  label, text, divisions, context, page: 2,
})
const long = 'Everyone should arrive early and help carry equipment from the parking lot. '.repeat(5)
const docs: SourceDocument[] = [
  {
    id: 'test', title: 'Test Handbook', stream: 'All', season: '2026', url: 'https://example.test/a.pdf',
    checked_at: '2026-01-01T00:00:00Z', changed_at: '2026-01-01T00:00:00Z', hash: 'h', method: 'm', mode: 'index', divisions: [],
    rules: [
      {
        number: 'B1.01', title: 'Bat Rules', page: 2,
        clauses: [
          clause('a', 'Every bat must be inspected.'),
          clause('b', 'Coloured bats are allowed as follows.'),
          clause('b(i)', 'For 12U play, blue only.', ['12U'], 'Coloured bats are allowed as follows.'),
          clause('b(ii)', 'For 14U and 15U play, green only.', ['14U', '15U'], 'Coloured bats are allowed as follows.'),
        ],
      },
      {
        number: 'B2.01', title: 'Arm Care', page: 2,
        clauses: [clause('a', `A 15U pitcher may finish the at bat of the batter. ${long} The orange towel is last.`, ['15U'])],
      },
      { number: 'B2.02', title: 'Arm Care Penalties', page: 2, clauses: [clause('a', 'The towel is orange. Base first.')] },
    ],
  },
]
const data = buildData(docs)
const engine = loadEngine(JSON.parse(JSON.stringify(data)))
const hits = (q: string) =>
  search(engine, q).groups.flatMap((g) => g.hits.map((h) => `${h.number} ${h.clause}${h.general ? ' general' : ''}`))

describe('search', () => {
  it('finds the clause for the division, then clauses that state no division', () => {
    for (const q of ['15U bat', '15u bats', '15 U bat', 'u15 bat', 'what bat for 15U']) {
      const found = hits(q)
      expect(found[0]).toBe('B1.01 b(ii)')
      expect(found.slice(1).sort()).toEqual(['B1.01 a general', 'B1.01 b general'])
    }
  })
  it('finds rule numbers whole or in part', () => {
    expect(hits('b2.02')).toEqual(['B2.02 a'])
    expect(hits('B2')).toHaveLength(2)
  })
  it('handles synonyms, typos and unfinished words', () => {
    expect(hits('pitch count')).toContain('B2.01 a')
    expect(hits('penaltys')[0]).toBe('B2.02 a')
    expect(hits('inspec')).toEqual(['B1.01 a'])
  })
  it('covers the younger age of a group and says so', () => {
    const [hit] = search(engine, '14U pitch count').groups[0].hits
    expect(hit).toMatchObject({ number: 'B2.01', viaGroup: 'The rule says 15U, which covers 14U.' })
    expect(search(engine, '14U bat').groups[0].hits[0].viaGroup).toBeNull()
    expect(groupAges(['18U'], 'At 18U only, bring snacks.')).toEqual([])
    expect(groupAges(['10U', '11U'], 'For 10U and 11U.')).toEqual([])
  })
  it('labels partial matches', () => {
    expect(search(engine, 'green towel').partial).toBe(true)
    expect(search(engine, '15U bat').partial).toBe(false)
  })
  it('returns nothing for empty or stop-word input', () => {
    for (const q of ['  ', 'the', '""', '"']) expect(hits(q)).toEqual([])
  })
})

describe('quoted search', () => {
  it('matches only the exact words in order', () => {
    expect(hits('"orange towel"')).toEqual(['B2.01 a'])
    expect(hits('"towel orange"')).toEqual([])
    expect(hits('"15U bat"')).toEqual([])
    expect(hits('"coloured bat"')).toEqual([])
    expect(hits('"for 14u and 15u play"')).toEqual(['B1.01 b(ii)'])
  })
  it('accepts iPhone curly quotes and extra words', () => {
    expect(hits('\u201corange towel\u201d')).toEqual(['B2.01 a'])
    expect(hits('"green only" 15U')).toEqual(['B1.01 b(ii)'])
    expect(hits('"green only" 12U')).toEqual([])
  })
  it('treats an unfinished quote as ordinary words', () => {
    expect(hits('"green only')).toEqual(['B1.01 b(ii)'])
  })
})

describe('public data', () => {
  it('caps excerpts', () => {
    expect(excerpt(long).length).toBeLessThanOrEqual(EXCERPT_CAP)
    expect(excerpt(long).endsWith('…')).toBe(true)
    expect(excerpt('Too short to cut in half.')).toBe('')
    for (let n = 1; n <= 75; n++) {
      const text = long.slice(0, n * 5)
      expect(excerpt(text).length).toBeLessThanOrEqual(text.trim().length / 2)
    }
  })
  it('passes the leak check, and the check catches leaks', () => {
    expect(findLeaks(docs, JSON.stringify(data))).toEqual([])
    expect(findLeaks(docs, JSON.stringify({ ...data, extra: long }))).not.toEqual([])
    const bad = JSON.parse(JSON.stringify(data))
    bad.index.storedFields[0].excerpt = 'x'.repeat(121)
    expect(findLeaks(docs, JSON.stringify(bad))).not.toEqual([])
  })
})

describe('facts', () => {
  const green = docs[0].rules[0].clauses[3].text
  const fact = (id: string, divisions: string[], checked: boolean, source = green): Fact => ({
    id, clause: 'test:B1.01:b(ii)', divisions, checked, text: `${id} fact`, source: sourceHash(source),
  })
  const facts = [fact('fourteen', ['14U'], true), fact('fifteen', ['15U'], true), fact('draft', [], false)]
  const shown = (q: string, all: Fact[], drafts = false) =>
    search(loadEngine(buildData(docs, all, drafts)), q).groups.flatMap((g) => g.hits.flatMap((h) => h.facts.map((f) => f.text)))

  it('shows only the division asked about', () => {
    expect(shown('15U bat', facts)).toEqual(['fifteen fact'])
    expect(shown('green', facts)).toEqual(['fourteen fact', 'fifteen fact'])
  })
  it('leaves drafts out of a normal build', () => {
    expect(JSON.stringify(buildData(docs, facts))).not.toContain('draft fact')
    expect(shown('15U bat', facts, true)).toContain('draft fact')
  })
  it('hides a fact when its source clause changes or goes, even in review', () => {
    const changed = fact('old', [], true, 'For 14U and 15U play, red only.')
    const gone = { ...fact('gone', [], true), clause: 'test:B9.99:a' }
    expect(staleFacts(docs, [changed, gone])).toHaveLength(2)
    expect(shown('15U bat', [changed, gone], true)).toEqual([])
  })
  it('a fact that copies the rule fails the leak check', () => {
    const copied = { ...fact('copy', [], true), text: docs[0].rules[1].clauses[0].text }
    expect(findLeaks(docs, JSON.stringify(buildData(docs, [copied])))).not.toEqual([])
  })
})

describe('several documents', () => {
  const copy: SourceDocument = {
    ...docs[0], id: 'copy', title: 'Copied Handbook', stream: 'Select',
    rules: [{ ...docs[0].rules[1], number: 'C9.01' }],
  }
  const form: SourceDocument = { ...docs[0], id: 'form', title: 'Injury Form', mode: 'link_only', rules: [] }
  const both = loadEngine(buildData([...docs, copy, form]))

  it('shows repeated text once and says where else it is', () => {
    const { groups } = search(both, 'orange towel last')
    expect(groups).toHaveLength(1)
    expect(groups[0].hits[0]).toMatchObject({ number: 'B2.01', also: [{ document: 'Copied Handbook', number: 'C9.01' }] })
  })
  it('finds documents that are only linked to', () => {
    expect(search(both, 'injury').groups[0].hits[0]).toMatchObject({ title: 'Injury Form', page: null })
  })
})

describe('filters', () => {
  const select: SourceDocument = {
    ...docs[0], id: 'sel', title: 'Select Handbook', stream: 'Select',
    rules: [{ number: 'S1', title: 'Towels', page: 1, clauses: [clause('a', 'Bring a striped towel to every game you play.')] }],
  }
  const repeat: SourceDocument = { ...select, id: 'rep', title: 'Rep Handbook', stream: 'Rep' }
  const found = (engine: ReturnType<typeof loadEngine>, q: string, age = '', stream = '') =>
    search(engine, q, { age, stream }).groups.flatMap((g) => g.hits.map((h) => `${h.number} ${h.clause}${h.general ? ' general' : ''}`))

  it('by age: keeps that age and its group, marks undivided rules, drops other ages', () => {
    expect(found(engine, 'bat', '15U').sort()).toEqual(['B1.01 a general', 'B1.01 b general', 'B1.01 b(ii)'])
    expect(found(engine, '"green only"', '15U')).toEqual(['B1.01 b(ii)'])
    expect(found(engine, '"green only"', '12U')).toEqual([])
    expect(found(engine, 'orange towel last', '14U')).toEqual(['B2.01 a'])
    expect(found(engine, '15U bat', '15U')[0]).toBe('B1.01 b(ii)')
  })
  it('by stream: keeps shared rules, including text first listed under the other stream', () => {
    const e = loadEngine(buildData([...docs, repeat, select]))
    expect(found(e, 'striped', '', 'Select')).toEqual(['S1 a'])
    expect(found(e, 'bat', '', 'Select')).toHaveLength(4)
    expect(found(loadEngine(buildData([repeat])), 'striped', '', 'Select')).toEqual([])
  })
})

describe('saved and status', () => {
  it('looks up saved clauses in order and skips missing ones', () => {
    const { groups } = byIds(engine, ['test:B2.01:a', 'test:gone:a', 'test:B1.01:b'])
    expect(groups.flatMap((g) => g.hits.map((h) => h.id))).toEqual(['test:B2.01:a', 'test:B1.01:b'])
  })
  it('publishes only known status fields', () => {
    const raw = { run_at: 'x', documents: [{ id: 'test', ok: false, error: 'NOT_FOUND', secret: 'C:/Users/me' }] }
    const text = JSON.stringify(buildStatus(docs, raw))
    expect(text).toContain('NOT_FOUND')
    expect(text).not.toMatch(/secret|Users|inspected/)
  })
})
