import { useEffect, useMemo, useState } from 'react'
import { Rule, type SavedRules } from './Results'
import { Saved } from './Saved'
import { type DataFile, type Engine, type Filters, loadEngine, search, type SearchResult } from './search'
import { Status } from './Status'
import {
  type Bookmark, loadBookmarks, loadFilters, saveBookmarks, saveFilters, toBookmark,
} from './storage'

const EXAMPLES = ['15U bat', 'pitch count', '"double first base"', 'ejection']
const AGES = [...Array.from({ length: 15 }, (_, i) => `${i + 8}U`), 'Senior']
const RULES_SHOWN = 10
const VIEWS = [
  ['search', 'Search'],
  ['saved', 'Saved'],
  ['status', 'Status'],
] as const
type View = (typeof VIEWS)[number][0]

export const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' })

const currentView = (): View => VIEWS.find(([id]) => `#${id}` === location.hash)?.[0] ?? 'search'

function summary({ groups, phrases, partial }: SearchResult, filtered: boolean) {
  const rules = groups.length === 1 ? 'rule' : 'rules'
  if (groups.length) return partial ? 'No clause has all of those words. Showing partial matches.' : `${groups.length} ${rules} found`
  if (phrases.length) return `No exact match. Remove the quotes${filtered ? ' or the filters' : ''} to widen the search.`
  return filtered ? 'No rule found with these filters. Try clearing them.' : 'No rule found. Try fewer words.'
}

export function App() {
  const [view, setView] = useState(currentView)
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState(loadFilters)
  const [bookmarks, setBookmarks] = useState(loadBookmarks)
  const [storageFailed, setStorageFailed] = useState(false)
  const [engine, setEngine] = useState<Engine>()
  const [failed, setFailed] = useState(false)
  const [allFor, setAllFor] = useState<SearchResult>()

  useEffect(() => {
    fetch('./data/index.json')
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json() as Promise<DataFile>
      })
      .then((data) => setEngine(loadEngine(data)))
      .catch(() => setFailed(true))
    const follow = () => {
      setView(currentView())
      scrollTo(0, 0)
    }
    addEventListener('hashchange', follow)
    return () => removeEventListener('hashchange', follow)
  }, [])

  const result = useMemo(
    () => (engine && query.trim() ? search(engine, query, filters) : undefined),
    [engine, query, filters],
  )
  const filtered = Boolean(filters.age || filters.stream)
  const changeFilters = (f: Filters) => {
    setFilters(f)
    saveFilters(f)
  }
  const changeBookmarks = (b: Bookmark[]) => {
    setBookmarks(b)
    setStorageFailed(!saveBookmarks(b))
  }
  const saved: SavedRules = {
    has: (id) => bookmarks.some((b) => b.id === id),
    toggle: (rule) =>
      changeBookmarks(
        saved.has(rule.id) ? bookmarks.filter((b) => b.id !== rule.id) : [...bookmarks, toBookmark(rule)],
      ),
  }

  return (
    <>
      <header>
        <div className="top">
          <h1>Rule Finder</h1>
          <nav aria-label="Main">
            {VIEWS.map(([id, name]) => (
              <a key={id} href={`#${id}`} aria-current={view === id ? 'page' : undefined}>
                {name}
              </a>
            ))}
          </nav>
        </div>
        <p>Unofficial. Always confirm in the official PDF.</p>
        {view === 'search' && (
          <>
            <input
              type="search"
              aria-label="Search rules"
              placeholder="Topic or rule number"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
              autoCorrect="off"
              enterKeyHint="search"
            />
            <div className="filters">
              <select aria-label="Age" value={filters.age} onChange={(e) => changeFilters({ ...filters, age: e.target.value })}>
                <option value="">All ages</option>
                {AGES.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
              <select aria-label="Division" value={filters.stream} onChange={(e) => changeFilters({ ...filters, stream: e.target.value })}>
                <option value="">Rep and Select</option>
                <option>Rep</option>
                <option>Select</option>
              </select>
            </div>
          </>
        )}
      </header>
      <main>
        {storageFailed && <p role="alert">This browser is blocking storage, so saved rules will be lost when you close it.</p>}
        {view !== 'status' && failed && <p role="alert">Rules could not be loaded. Check your connection and reload.</p>}
        {view !== 'status' && !failed && !engine && <p>Loading rules…</p>}
        {view === 'status' && <Status />}
        {view === 'saved' && engine && <Saved engine={engine} bookmarks={bookmarks} change={changeBookmarks} saved={saved} />}
        {view === 'search' && engine && !result && (
          <section aria-label="Example searches">
            <div className="examples">
              {EXAMPLES.map((e) => (
                <button key={e} type="button" onClick={() => setQuery(e)}>
                  {e}
                </button>
              ))}
            </div>
            <p className="muted">Use quotes to find exact words.</p>
          </section>
        )}
        {view === 'search' && result && (
          <>
            <p role="status" className="muted">{summary(result, filtered)}</p>
            <ol>
              {result.groups.slice(0, allFor === result ? undefined : RULES_SHOWN).map((g) => (
                <Rule key={`${query}|${filters.age}|${filters.stream}|${g.key}`} group={g} result={result} saved={saved} />
              ))}
            </ol>
            {allFor !== result && result.groups.length > RULES_SHOWN && (
              <button type="button" className="more" onClick={() => setAllFor(result)}>
                Show {result.groups.length - RULES_SHOWN} more rules
              </button>
            )}
          </>
        )}
      </main>
      <footer>
        {engine && <p>Sources last checked {day(engine.checkedAt)}.</p>}
        <p>
          Independent reference. Not affiliated with or endorsed by Baseball Ontario. Official publications at{' '}
          <a href="https://www.playoba.ca">playoba.ca</a> prevail.
        </p>
      </footer>
    </>
  )
}
