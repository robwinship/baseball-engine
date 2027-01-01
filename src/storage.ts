// Everything here stays in this browser. Nothing is uploaded.
import { type ClauseRecord, type Filters, NO_FILTERS } from './search'

export interface Bookmark {
  id: string
  number: string | null
  clause: string | null
  title: string
  document: string
}

const BOOKMARKS = 'rule-finder-bookmarks'
const FILTERS = 'rule-finder-filters'
const MAX = 1000
const AGE = /^(\d{1,2}U|Senior)$/

const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 300
const isOptional = (v: unknown): v is string | null => v === null || isText(v)

/** Accepts only well-formed entries and keeps only known fields. Returns null if it is not a bookmark list. */
export function parseBookmarks(json: string): Bookmark[] | null {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    return null
  }
  const list = (data as { bookmarks?: unknown } | null)?.bookmarks
  if (!Array.isArray(list) || list.length > MAX) return null
  const byId = new Map<string, Bookmark>()
  for (const b of list as Partial<Bookmark>[]) {
    if (!b || !isText(b.id) || !isText(b.title) || !isText(b.document)) return null
    if (!isOptional(b.number) || !isOptional(b.clause)) return null
    byId.set(b.id, { id: b.id, number: b.number, clause: b.clause, title: b.title, document: b.document })
  }
  return [...byId.values()]
}

export const exportBookmarks = (bookmarks: Bookmark[]) => JSON.stringify({ version: 1, bookmarks }, null, 2)

export const toBookmark = (r: ClauseRecord): Bookmark => ({
  id: r.id, number: r.number, clause: r.clause, title: r.title, document: r.document,
})

export function mergeBookmarks(current: Bookmark[], added: Bookmark[]): Bookmark[] {
  return [...new Map([...current, ...added].map((b) => [b.id, b])).values()].slice(0, MAX)
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null // Storage can be blocked, for example in some private modes.
  }
}

function write(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

export const loadBookmarks = () => parseBookmarks(read(BOOKMARKS) ?? '') ?? []
export const saveBookmarks = (b: Bookmark[]) => write(BOOKMARKS, exportBookmarks(b))

export function loadFilters(): Filters {
  try {
    const f = JSON.parse(read(FILTERS) ?? '') as Partial<Filters>
    return {
      age: typeof f.age === 'string' && AGE.test(f.age) ? f.age : '',
      stream: f.stream === 'Rep' || f.stream === 'Select' ? f.stream : '',
    }
  } catch {
    return NO_FILTERS
  }
}
export const saveFilters = (f: Filters) => write(FILTERS, JSON.stringify(f))
