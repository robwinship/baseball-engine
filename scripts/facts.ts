// List facts beside their source clause, or approve them after checking the official PDF.
//   npm run facts
//   npm run facts approve bat-size bat-14u-15u
import { writeFileSync } from 'node:fs'
import { FACTS, loadDocuments, loadFacts } from './load'
import { clauseTexts, sourceHash, staleFacts } from './public-data'

const [command, ...ids] = process.argv.slice(2)
const docs = loadDocuments()
const facts = loadFacts()
const texts = clauseTexts(docs)

if (command === 'approve') {
  const unknown = ids.filter((id) => !facts.some((f) => f.id === id && texts.has(f.clause)))
  if (!ids.length || unknown.length) {
    console.error(ids.length ? `No such fact, or its clause is gone: ${unknown.join(', ')}` : 'Name the facts to approve.')
    process.exit(1)
  }
  for (const f of facts.filter((f) => ids.includes(f.id))) {
    f.checked = true
    f.source = sourceHash(texts.get(f.clause)!)
  }
  writeFileSync(FACTS, `${JSON.stringify(facts, null, 2)}\n`)
  console.log(`Approved ${ids.length}. Run "npm run index" to rebuild.`)
} else {
  const stale = new Set(staleFacts(docs, facts))
  for (const f of facts) {
    const state = stale.has(f) ? 'CHANGED, RECHECK' : f.checked ? 'checked' : 'draft'
    console.log(`\n${f.id} [${state}] ${f.clause.split(':').slice(1).join(' ')}\n  Fact:   ${f.text}`)
    console.log(`  Source: ${(texts.get(f.clause) ?? 'clause not found').replace(/\s+/g, ' ')}`)
  }
}
