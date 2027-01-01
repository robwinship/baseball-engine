import { useState } from 'react'
import { Rule, type SavedRules } from './Results'
import { byIds, type Engine } from './search'
import { type Bookmark, exportBookmarks, mergeBookmarks, parseBookmarks } from './storage'

interface Props {
  engine: Engine
  bookmarks: Bookmark[]
  change: (bookmarks: Bookmark[]) => void
  saved: SavedRules
}

export function Saved({ engine, bookmarks, change, saved }: Props) {
  const [message, setMessage] = useState('')
  const result = byIds(engine, bookmarks.map((b) => b.id))
  const found = new Set(result.groups.flatMap((g) => g.hits.map((h) => h.id)))
  const missing = bookmarks.filter((b) => !found.has(b.id))

  function download() {
    const url = URL.createObjectURL(new Blob([exportBookmarks(bookmarks)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'saved-rules.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  async function upload(file: File) {
    const added = file.size > 1_000_000 ? null : parseBookmarks(await file.text())
    if (!added) return setMessage('That file is not a saved rules file. Nothing was changed.')
    const merged = mergeBookmarks(bookmarks, added)
    change(merged)
    setMessage(`${merged.length - bookmarks.length} added.`)
  }

  return (
    <>
      <h2 className="page">Saved rules</h2>
      {!bookmarks.length && <p>Nothing saved yet. Tap “Save” under any rule.</p>}
      <ol>
        {result.groups.map((g) => (
          <Rule key={g.key} group={g} result={result} saved={saved} showAll />
        ))}
        {missing.map((b) => (
          <li key={b.id}>
            <h2>
              {b.number && <span className="number">{b.number}</span>} {b.title}
            </h2>
            <p className="muted">
              {b.document}
              {b.clause && `, ${b.clause}`}
            </p>
            <p>This is no longer in the current rules. Search for its new version.</p>
            <button type="button" onClick={() => change(bookmarks.filter((x) => x.id !== b.id))}>
              Remove
            </button>
          </li>
        ))}
      </ol>
      <div className="actions">
        {bookmarks.length > 0 && (
          <button type="button" onClick={download}>
            Export
          </button>
        )}
        <label className="button">
          Import
          <input
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void upload(file)
            }}
          />
        </label>
      </div>
      <p role="status">{message}</p>
      <p className="muted">
        Saved rules stay in this browser and are not uploaded. Clearing browser data or changing devices removes them, so
        export a copy if you need one.
      </p>
    </>
  )
}
