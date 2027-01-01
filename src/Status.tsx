import { useEffect, useState } from 'react'
import { day } from './App'
import { reason, type StatusFile } from './health'

export function Status() {
  const [status, setStatus] = useState<StatusFile>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    fetch('./data/status.json')
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json() as Promise<StatusFile>
      })
      .then(setStatus)
      .catch(() => setFailed(true))
  }, [])

  if (failed) return <p role="alert">Status could not be loaded. Check your connection and reload.</p>
  if (!status) return <p>Loading status…</p>
  const problems = status.documents.filter((d) => !d.ok)
  return (
    <>
      <h2 className="page">System status</h2>
      <p>
        {problems.length
          ? `${problems.length} of ${status.documents.length} documents had a problem in the last check.`
          : `All ${status.documents.length} documents were checked successfully.`}{' '}
        Last check: {day(status.runAt)}.
      </p>
      <p className="muted">A successful check means we read the file that was posted. OBA may have announced changes that are not in it yet.</p>
      <ol>
        {[...problems, ...status.documents.filter((d) => d.ok)].map((d) => (
          <li key={d.id}>
            <h2>
              <a href={d.url} target="_blank" rel="noreferrer">
                {d.title}
              </a>
            </h2>
            <p className="muted">
              {d.season && `${d.season}. `}
              {d.linkOnly ? 'Link only, not searchable inside.' : `${d.rules} ${d.rules === 1 ? 'rule' : 'rules'}.`}
            </p>
            {d.ok ? (
              <p>Checked {day(d.lastSuccess)}.{!d.linkOnly && ` Content last changed or first seen ${day(d.changed)}.`}</p>
            ) : (
              <p>
                <strong className="draft">Problem:</strong> {reason(d.error)} Showing the copy from {day(d.lastSuccess)}.
              </p>
            )}
          </li>
        ))}
      </ol>
    </>
  )
}
