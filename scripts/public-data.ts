import { createHash } from 'node:crypto'
import MiniSearch from 'minisearch'
import { fingerprint } from '../src/exact'
import { type ClauseRecord, type DataFile, OPTIONS } from '../src/search'
import type { StatusFile } from '../src/health'

export interface SourceDocument {
  id: string
  title: string
  stream: string
  season: string | null
  url: string
  checked_at: string
  changed_at: string
  hash: string
  method: string
  mode: 'index' | 'link_only'
  divisions: string[]
  rules: {
    number: string | null
    title: string
    page: number
    clauses: { label: string | null; page: number; context: string; text: string; divisions: string[] }[]
  }[]
}

/** A short statement in our own words. "source" is the hash of the clause it was written from. */
export interface Fact {
  id: string
  clause: string
  divisions: string[]
  text: string
  checked: boolean
  source: string
}

export const EXCERPT_CAP = 120
const squash = (s: string) => s.replace(/\s+/g, ' ').trim()
export const sourceHash = (text: string) => createHash('sha256').update(squash(text)).digest('hex')

/** At most 120 characters and never more than half the clause. Empty if too short to be useful. */
export function excerpt(text: string): string {
  const full = squash(text)
  const cap = Math.min(EXCERPT_CAP, Math.floor(full.length / 2))
  if (cap < 20) return ''
  const cut = full.slice(0, cap - 1)
  // Step back to a whole word, unless the cut already falls at the end of one.
  const whole = full[cap - 1] === ' ' ? cut : cut.slice(0, Math.max(cut.lastIndexOf(' '), 0))
  const clean = whole.replace(/[\s,;:-]+$/, '')
  return clean ? `${clean}…` : ''
}

// The chart and many rules name only the older age of each pair. OBA's own pitching sheets use
// these groups: 10U_11U, 12U_13U, 14U_15U, 16U-18U and 19U-22U.
const AGE_GROUPS: Record<string, string[]> = {
  '11U': ['10U'],
  '13U': ['12U'],
  '15U': ['14U'],
  '18U': ['16U', '17U'],
  '22U': ['19U', '20U', '21U'],
}

/** Younger ages covered by a stated group age, unless the text says "18U only". */
export function groupAges(divisions: string[], text: string): string[] {
  return divisions.flatMap((d) =>
    new RegExp(`\\b${d}\\s+only\\b|\\bonly\\s+(at\\s+|for\\s+|in\\s+)?${d}\\b`, 'i').test(text)
      ? []
      : (AGE_GROUPS[d] ?? []).filter((a) => !divisions.includes(a)),
  )
}

const records = (docs: SourceDocument[]) =>
  docs.flatMap((doc) =>
    doc.rules.flatMap((rule, n) =>
      rule.clauses.map((clause) => ({
        doc, rule, clause,
        ruleId: `${doc.id}:${rule.number ?? `s${n + 1}`}`,
        id: `${doc.id}:${rule.number ?? `s${n + 1}`}:${clause.label ?? 'intro'}`,
      })),
    ),
  )

type SourceRecord = ReturnType<typeof records>[number]

/** Word-for-word repeats are published once, under the document listed first in sources.json. */
function mergeRepeats(all: SourceRecord[]) {
  const first = new Map<string, SourceRecord & { repeats: SourceRecord[] }>()
  for (const r of all) {
    const words = r.clause.text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
    const key = words.length < 40 ? r.id : `${r.rule.title.toLowerCase()}|${words}`
    const seen = first.get(key)
    if (seen) seen.repeats.push(r)
    else first.set(key, { ...r, repeats: [] })
  }
  return [...first.values()]
}

export const clauseTexts = (docs: SourceDocument[]) => new Map(records(docs).map((r) => [r.id, r.clause.text]))

/** Facts whose clause has changed or gone since they were written. They are never published. */
export function staleFacts(docs: SourceDocument[], facts: Fact[]): Fact[] {
  const texts = clauseTexts(docs)
  return facts.filter((f) => sourceHash(texts.get(f.clause) ?? '') !== f.source)
}

function publishFacts(docs: SourceDocument[], facts: Fact[], drafts: boolean): DataFile['facts'] {
  const stale = new Set(staleFacts(docs, facts))
  const out: DataFile['facts'] = {}
  for (const f of facts) {
    if (stale.has(f) || !(f.checked || drafts)) continue
    ;(out[f.clause] ??= []).push({ text: f.text, divisions: f.divisions, draft: !f.checked })
  }
  return out
}

export function buildData(docs: SourceDocument[], facts: Fact[] = [], drafts = false): DataFile {
  const index = new MiniSearch(OPTIONS)
  const exact: DataFile['exact'] = {}
  const merged = mergeRepeats(records(docs))
  merged.forEach(({ doc, rule, clause, id, ruleId, repeats }, order) => {
    const ages = groupAges(clause.divisions, clause.text)
    index.add({
      id, ruleId, order,
      number: rule.number,
      clause: clause.label,
      title: rule.title,
      document: doc.title,
      season: doc.season,
      stream: doc.stream,
      divisions: clause.divisions,
      groupAges: ages,
      page: clause.page,
      url: doc.url,
      excerpt: excerpt(clause.text),
      also: repeats.map((r) => ({
        document: r.doc.title, stream: r.doc.stream, number: r.rule.number, clause: r.clause.label, page: r.clause.page, url: r.doc.url,
      })),
      text: clause.text,
      // Divisions are already inherited where they apply; the parent's own must not match here.
      context: `${doc.title} ${clause.context}`.replace(/\b\d{1,2}U\b/gi, ' '),
    })
    exact[id] = fingerprint([rule.number ?? '', rule.title, clause.text])
  })
  docs.filter((d) => d.mode === 'link_only').forEach((doc, n) => {
    index.add({
      id: `${doc.id}:link:intro`, ruleId: `${doc.id}:link`, order: merged.length + n,
      number: null, clause: null, title: doc.title, document: doc.title, season: doc.season, stream: doc.stream,
      divisions: doc.divisions, groupAges: [], page: null, url: doc.url, excerpt: '', also: [], text: '', context: '',
    })
    exact[`${doc.id}:link:intro`] = fingerprint([doc.title])
  })
  const json = index.toJSON()
  // Sorted, so the order words first appeared in is not published.
  json.index.sort((a, b) => (a[0] < b[0] ? -1 : 1))
  return { checkedAt: docs.map((d) => d.checked_at).sort()[0], index: json, exact, facts: publishFacts(docs, facts, drafts) }
}

/** Share of all rule text that is readable in the excerpts, from 0 to 1. Repeats count once. */
export function publishedShare(docs: SourceDocument[]): number {
  const all = mergeRepeats(records(docs))
  const total = all.reduce((n, r) => n + squash(r.clause.text).length, 0)
  return all.reduce((n, r) => n + excerpt(r.clause.text).length, 0) / total
}

/** Returns problems. Apart from the exact approved excerpts, no run of source text may appear. */
export function findLeaks(docs: SourceDocument[], publicText: string): string[] {
  const problems: string[] = []
  const data = JSON.parse(publicText) as DataFile
  const stored = new Map<string, string>()
  for (const [short, fields] of Object.entries(data.index.storedFields)) {
    const record = fields as unknown as ClauseRecord
    stored.set(data.index.documentIds[short as unknown as number] as string, record.excerpt)
    record.excerpt = ''
  }
  const merged = mergeRepeats(records(docs))
  for (const { clause, id } of merged) {
    const published = stored.get(id)
    if (published === undefined) problems.push(`${id}: missing from the index`)
    else if (published !== excerpt(clause.text) || published.length > Math.min(EXCERPT_CAP, clause.text.length / 2)) {
      problems.push(`${id}: excerpt is not the approved one`)
    }
  }
  // Compare runs of 40 letters and digits, so spacing, quotes and escapes cannot hide a copy.
  // Headings are published on purpose, so a run that is only heading text is allowed.
  const plain = (s: string) => s.toLowerCase().replace(/\\[nrt]/g, ' ').replace(/[^\p{L}\p{N}]+/gu, '')
  const rest = plain(JSON.stringify(data))
  const runs = new Set<string>()
  for (let i = 0; i + 40 <= rest.length; i++) runs.add(rest.slice(i, i + 40))
  const headings = plain(docs.flatMap((d) => [d.title, ...d.rules.map((r) => r.title)]).join('|'))
  for (const { clause, id } of records(docs)) {
    const body = plain(clause.text)
    for (let i = 0; i + 40 <= body.length; i++) {
      const run = body.slice(i, i + 40)
      if (runs.has(run) && !headings.includes(run)) {
        problems.push(`${id}: rule text found in public data`)
        break
      }
    }
  }
  return problems
}

export interface CollectorStatus {
  run_at: string
  documents: { id: string; ok: boolean; error: string | null }[]
}

/** Only fields named here are published, so nothing internal can slip into the status page. */
export function buildStatus(docs: SourceDocument[], status: CollectorStatus): StatusFile {
  const runs = new Map(status.documents.map((d) => [d.id, d]))
  return {
    runAt: status.run_at,
    documents: docs.map((d) => {
      const run = runs.get(d.id)
      return {
        id: d.id,
        title: d.title,
        url: d.url,
        season: d.season,
        linkOnly: d.mode === 'link_only',
        rules: d.rules.length,
        ok: run?.ok ?? false,
        error: run ? run.error : 'NOT_CHECKED',
        lastSuccess: d.checked_at,
        changed: d.changed_at,
        hash: d.hash,
        method: d.method,
      }
    }),
  }
}
