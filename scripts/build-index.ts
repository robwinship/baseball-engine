// "--drafts" adds unchecked facts for private review. Never use it for a public build.
import { mkdirSync, writeFileSync } from 'node:fs'
import { loadDocuments, loadFacts, loadStatus } from './load'
import { buildData, buildStatus, findLeaks, publishedShare, staleFacts } from './public-data'

const drafts = process.argv.includes('--drafts')
const docs = loadDocuments()
const facts = loadFacts()
const data = buildData(docs, facts, drafts)
const output = JSON.stringify(data)
const problems = findLeaks(docs, output)
if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}
mkdirSync('public/data', { recursive: true })
writeFileSync('public/data/index.json', output)
writeFileSync('public/data/status.json', JSON.stringify(buildStatus(docs, loadStatus())))

const rules = docs.flatMap((d) => d.rules)
const clauses = rules.reduce((n, r) => n + r.clauses.length, 0)
const shown = Object.values(data.facts).flat()
console.log(`${docs.length} document(s), ${rules.length} rules, ${clauses} clauses, ${Math.round(output.length / 1024)} KB`)
console.log(`Leak check passed. Excerpts show ${Math.round(publishedShare(docs) * 100)}% of the rule text.`)
console.log(`${shown.length} of ${facts.length} facts included, ${shown.filter((f) => f.draft).length} of them drafts.`)
for (const f of staleFacts(docs, facts)) console.warn(`HIDDEN, source clause changed: ${f.id}`)
