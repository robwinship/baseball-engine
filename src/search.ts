import MiniSearch, { type Options, type Query } from 'minisearch'
import { hasPhrase } from './exact'

export interface Place {
  document: string
  stream: string
  number: string | null
  clause: string | null
  page: number
  url: string
}

export interface ClauseRecord {
  id: string
  ruleId: string
  number: string | null
  clause: string | null
  order: number
  title: string
  document: string
  season: string | null
  stream: string
  divisions: string[]
  /** Younger ages covered because the rule names only the older age of the group. */
  groupAges: string[]
  /** Null for a document that is only linked to. */
  page: number | null
  url: string
  excerpt: string
  /** Other documents that repeat this clause word for word. */
  also: Place[]
}

export interface PublicFact {
  text: string
  divisions: string[]
  draft: boolean
}

export interface DataFile {
  checkedAt: string
  index: ReturnType<MiniSearch['toJSON']>
  exact: Record<string, number[]>
  facts: Record<string, PublicFact[]>
}

export interface Engine {
  index: MiniSearch
  exact: Map<string, Set<number>>
  facts: Record<string, PublicFact[]>
  checkedAt: string
}

export interface Hit extends ClauseRecord {
  /** Shown beside a division match because it states no division of its own. */
  general: boolean
  facts: PublicFact[]
  /** Set when the match came from an age group: the age asked about, and the age stated. */
  viaGroup: string | null
}

export interface Filters {
  /** Such as "15U", or empty for all ages. */
  age: string
  /** "Rep", "Select" or empty for both. */
  stream: string
}

export const NO_FILTERS: Filters = { age: '', stream: '' }

export interface RuleGroup {
  key: string
  hits: Hit[]
}

/** How many clauses to show at first: a few, but never fewer than all that hold a checked answer. */
export const initialCount = (g: RuleGroup) => Math.max(4, g.hits.filter((h) => !h.general && h.facts.length).length)

export interface SearchResult {
  groups: RuleGroup[]
  phrases: string[]
  words: string[]
  /** True when no clause has every word, so these are partial matches. */
  partial: boolean
}

const STOP = new Set(
  'a an and are as at be by can do does for from how i in is it my of on or the to what when which with'.split(' '),
)
const DIVISION = /^\d{1,2}u$/
const RULE_NUMBER = /^[a-z]{1,3}\d+(\.\d+)?$/

// Keeps rule numbers such as "A11.01" whole. "At bat" is a turn at the plate, not a bat.
const tokenize = (text: string) =>
  text.replace(/\bat[\s-]+bats?\b/gi, 'atbat').match(/[a-z]{1,3}\d+\.\d+|[\p{L}\p{N}]+/giu) ?? []

const processTerm = (term: string) => {
  const t = term.toLowerCase()
  if (STOP.has(t)) return null
  if (/^[a-z]{3,}ies$/.test(t)) return `${t.slice(0, -3)}y`
  return /^[a-z]{2,}[^s]s$/.test(t) ? t.slice(0, -1) : t
}

// "text" and "context" are indexed but never stored, so they are absent from the public file.
export const OPTIONS: Options = {
  fields: ['number', 'title', 'divisions', 'groupAges', 'text', 'context'],
  storeFields: [
    'ruleId', 'number', 'clause', 'order', 'title', 'document', 'season', 'stream', 'divisions', 'groupAges', 'page',
    'url', 'excerpt', 'also',
  ],
  tokenize,
  processTerm,
  searchOptions: { boost: { number: 10, title: 3, divisions: 1.5, groupAges: 1, context: 0.3 } },
}

const SYNONYMS: [RegExp, string][] = [
  [/\bbpf\b/gi, 'bat'],
  [/\bpitch(ing)? (counts?|limits?)\b/gi, 'arm care'],
  [/\b(rest days?|days? (of )?rest)\b/gi, 'arm care'],
  [/\bsafety bags?\b/gi, 'safety base'],
  [/\beject(ed|ions?)\b/gi, 'discipline'],
]

export const loadEngine = (data: DataFile): Engine => ({
  index: MiniSearch.loadJS(data.index, OPTIONS),
  exact: new Map(Object.entries(data.exact).map(([id, h]) => [id, new Set(h)])),
  facts: data.facts,
  checkedAt: data.checkedAt,
})

const terms = (text: string) => tokenize(text).flatMap((t) => processTerm(t) ?? [])

function find(engine: Engine, text: string, combineWith: 'AND' | 'OR'): ClauseRecord[] {
  const variants = [text]
  for (const [pattern, replacement] of SYNONYMS) {
    const swapped = text.replace(pattern, replacement)
    if (swapped !== text) variants.push(swapped)
  }
  // Guess at endings or typos only for words the rules never use: "bat" must not match "batter".
  const known = (term: string) => engine.index.search(term, { prefix: false, fuzzy: false }).length > 0
  const unknown = new Set(variants.flatMap(terms).filter((t) => !known(t)))
  const query: Query = {
    combineWith: 'OR',
    queries: variants.map((v) => ({ combineWith, queries: [v] })),
  }
  return engine.index.search(query, {
    prefix: (t) => unknown.has(t) && (RULE_NUMBER.test(t) || /^[a-z]{3,}$/.test(t)),
    // Never fuzzy-match digits: 15U must not match 14U.
    fuzzy: (t) => (unknown.has(t) && /^[a-z]{5,}$/.test(t) ? 0.2 : false),
  }) as unknown as ClauseRecord[]
}

export function search(engine: Engine, input: string, filters: Filters = NO_FILTERS): SearchResult {
  const phrases: string[] = []
  // iPhone keyboards type curly quotes. An unfinished quote is treated as ordinary words.
  const loose = input
    .replace(/[\u201c\u201d\u201e\u2033]/g, '"')
    .replace(/"([^"]*)"/g, (_, phrase: string) => {
      if (/[\p{L}\p{N}]/u.test(phrase)) phrases.push(phrase.trim())
      return ' '
    })
    // Coaches type "15 U" or "u15" as well as "15U".
    .replace(/\b(\d{1,2})\s+u\b/gi, '$1U')
    .replace(/\bu(\d{1,2})\b/gi, '$1U')
  const looseTerms = terms(loose)
  const words = [...new Set(looseTerms)]
  if (!looseTerms.length && !phrases.length) return { groups: [], phrases, words, partial: false }

  const asked = words.filter((w) => DIVISION.test(w)).map((w) => w.toUpperCase())
  if (filters.age && !asked.includes(filters.age)) asked.push(filters.age)
  // One clause can hold facts for several divisions, so show only those asked about.
  const factsFor = (r: ClauseRecord) =>
    (engine.facts[r.id] ?? []).filter(
      (f) => !asked.length || !f.divisions.length || f.divisions.some((d) => asked.includes(d)),
    )
  const viaGroup = (r: ClauseRecord) => {
    const age = asked.find((d) => r.groupAges.includes(d))
    const stated = r.divisions.find((d) => parseInt(d) > parseInt(age ?? ''))
    return age && stated ? `The rule says ${stated}, which covers ${age}.` : null
  }
  const exact = (r: ClauseRecord) => {
    const print = engine.exact.get(r.id)
    return print !== undefined && phrases.every((p) => hasPhrase(print, p))
  }
  const all = () => engine.index.search(MiniSearch.wildcard) as unknown as ClauseRecord[]
  const inStream = (r: ClauseRecord) =>
    !filters.stream || [r.stream, ...r.also.map((a) => a.stream)].some((s) => s === 'All' || s === filters.stream)
  // A rule that states no division stays in, because it may apply to every age.
  const forAge = (r: ClauseRecord) =>
    !filters.age || !r.divisions.length || r.divisions.includes(filters.age) || r.groupAges.includes(filters.age)
  const allowed = (r: ClauseRecord) => inStream(r) && forAge(r)
  let found = (looseTerms.length ? find(engine, loose, 'AND') : all()).filter((r) => exact(r) && allowed(r))
  let partial = false
  // Quotes mean exact, so never fall back to partial matches when they are used.
  if (!found.length && !phrases.length && looseTerms.length > 1) {
    found = find(engine, loose, 'OR').filter(allowed)
    partial = found.length > 0
  }

  const groups = new Map<string, RuleGroup>()
  for (const r of found) {
    const key = r.ruleId
    if (!groups.has(key)) groups.set(key, { key, hits: [] })
    groups.get(key)!.hits.push({
      ...r, general: filters.age !== '' && !r.divisions.length, facts: factsFor(r), viaGroup: viaGroup(r),
    })
  }

  // A clause with no stated division may still bind a 15U team, so show it with the 15U match.
  const topic = looseTerms.filter((t) => !DIVISION.test(t))
  if (!partial && !phrases.length && topic.length && topic.length < looseTerms.length) {
    const shown = new Set(found.map((r) => r.id))
    for (const r of find(engine, topic.join(' '), 'AND')) {
      if (!r.divisions.length && !shown.has(r.id) && allowed(r)) groups.get(r.ruleId)?.hits.push({ ...r, general: true, facts: factsFor(r), viaGroup: null })
    }
  }
  // Only the first few clauses of a rule are shown, so those with a checked answer go first.
  for (const g of groups.values()) {
    g.hits.sort((a, b) => Number(a.general) - Number(b.general) || Number(b.facts.length > 0) - Number(a.facts.length > 0))
  }
  // Then rules that hold a checked answer to this search, and the rest by relevance.
  const answers = (g: RuleGroup) => Number(g.hits.some((h) => !h.general && h.facts.length > 0))
  const ordered = [...groups.values()].sort((a, b) => answers(b) - answers(a))
  return { groups: ordered, phrases, words, partial }
}

/** Looks up saved clauses, keeping the order they were saved in. */
export function byIds(engine: Engine, ids: string[]): SearchResult {
  const groups = new Map<string, RuleGroup>()
  for (const id of ids) {
    const stored = engine.index.getStoredFields(id)
    if (!stored) continue
    const r = { ...stored, id } as unknown as ClauseRecord
    if (!groups.has(r.ruleId)) groups.set(r.ruleId, { key: r.ruleId, hits: [] })
    groups.get(r.ruleId)!.hits.push({ ...r, general: false, facts: engine.facts[id] ?? [], viaGroup: null })
  }
  return { groups: [...groups.values()], phrases: [], words: [], partial: false }
}
