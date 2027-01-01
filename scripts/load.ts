import { existsSync, readFileSync } from 'node:fs'
import type { CollectorStatus, Fact, SourceDocument } from './public-data'

export const FACTS = 'data/facts.json'

/** Collected documents, in the order of sources.json. */
export function loadDocuments(): SourceDocument[] {
  const { documents } = JSON.parse(readFileSync('collector/sources.json', 'utf8')) as { documents: { id: string }[] }
  const files = documents.map((d) => `collector/.cache/documents/${d.id}.json`)
  const missing = files.filter((f) => !existsSync(f))
  if (missing.length) throw new Error(`Run the collector first. Not collected: ${missing.join(', ')}`)
  return files.map((f) => JSON.parse(readFileSync(f, 'utf8')) as SourceDocument)
}

export const loadFacts = () => JSON.parse(readFileSync(FACTS, 'utf8')) as Fact[]
export const loadStatus = () => JSON.parse(readFileSync('collector/.cache/status.json', 'utf8')) as CollectorStatus
