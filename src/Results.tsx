import { useState } from 'react'
import { containsPhrase } from './exact'
import { type ClauseRecord, type Hit, initialCount, type RuleGroup, type SearchResult } from './search'

export interface SavedRules {
  has: (id: string) => boolean
  toggle: (rule: ClauseRecord) => void
}

interface RuleProps {
  group: RuleGroup
  result: SearchResult
  saved: SavedRules
  showAll?: boolean
}

export function Rule({ group, result, saved, showAll = false }: RuleProps) {
  const [open, setOpen] = useState(showAll)
  const rule = group.hits[0]
  const hits = open ? group.hits : group.hits.slice(0, initialCount(group))
  const inOrder = (general: boolean) => hits.filter((h) => h.general === general).sort((a, b) => Number(b.facts.length > 0) - Number(a.facts.length > 0) || a.order - b.order)
  const general = inOrder(true)
  const hidden = group.hits.length - hits.length
  return (
    <li>
      <h2>
        {rule.number && <span className="number">{rule.number}</span>} {rule.title}
      </h2>
      <p className="muted">
        {rule.document}
        {rule.season && `, ${rule.season}`}
        {rule.stream !== 'All' && <strong className="stream">{rule.stream}</strong>}
      </p>
      {inOrder(false).map((h) => <Clause key={h.id} hit={h} result={result} saved={saved} />)}
      {general.length > 0 && <h3>Also in this rule, no division stated</h3>}
      {general.map((h) => <Clause key={h.id} hit={h} result={result} saved={saved} />)}
      {hidden > 0 && (
        <button type="button" onClick={() => setOpen(true)}>
          Show {hidden} more from this rule
        </button>
      )}
    </li>
  )
}

function Clause({ hit, result, saved }: { hit: Hit; result: SearchResult; saved: SavedRules }) {
  const isSaved = saved.has(hit.id)
  const later = result.phrases.some((p) => !containsPhrase(hit.excerpt, p) && !containsPhrase(hit.title, p))
  return (
    <div className="clause">
      {hit.facts.length > 0 && (
        <div className="facts">
          <h3>In our words</h3>
          {hit.facts.map((f) => (
            <p key={f.text}>
              {f.draft && <strong className="draft">Draft, not checked</strong>} {f.text}
            </p>
          ))}
        </div>
      )}
      {hit.viaGroup && <p className="muted">{hit.viaGroup}</p>}
      <p>
        {hit.clause && <strong className="number">{hit.clause}</strong>}{' '}
        {hit.excerpt && <Marked text={hit.excerpt} result={result} />}
      </p>
      {later && <p className="muted">Your exact words come later in this clause.</p>}
      <a className="open" href={hit.url} target="_blank" rel="noreferrer">
        {hit.page === null ? (
          `Open ${hit.title}`
        ) : (
          <>
            {hit.excerpt ? 'Continues in the official PDF' : 'Read in the official PDF'}, <strong>page {hit.page}</strong>
          </>
        )}
      </a>
      <button
        type="button"
        className="save"
        aria-pressed={isSaved}
        aria-label={`Save ${[hit.number, hit.clause, hit.title].filter(Boolean).join(' ')}`}
        onClick={() => saved.toggle(hit)}
      >
        {isSaved ? '★ Saved' : '☆ Save'}
      </button>
      {hit.url.startsWith('https://ondeck.') && <p className="muted">ONDeck may ask you to sign in.</p>}
      {hit.also.length > 0 && (
        <p className="muted">
          Same text in{' '}
          {hit.also.map((a, i) => (
            <span key={`${a.document}${a.number}${a.clause}${a.page}`}>
              {i > 0 && '; '}
              <a href={a.url} target="_blank" rel="noreferrer">
                {a.document}
              </a>
              , {[a.number, a.clause].filter(Boolean).join(' ')} page {a.page}
            </span>
          ))}
        </p>
      )}
    </div>
  )
}

function Marked({ text, result }: { text: string; result: SearchResult }) {
  const pieces = [
    ...result.phrases.map((p) => (p.match(/[\p{L}\p{N}]+/gu) ?? []).join('[^\\p{L}\\p{N}]+')),
    ...result.words.map((w) => `${w.replace(/\./g, '\\.')}s?`),
  ]
  if (!pieces.length) return <>{text}</>
  const parts = text.split(new RegExp(`(?<![\\p{L}\\p{N}])(${pieces.join('|')})(?![\\p{L}\\p{N}])`, 'giu'))
  return <>{parts.map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}</>
}
