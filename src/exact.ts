// Exact-phrase lookup without publishing readable text: each clause has a sorted set of
// hashes of its 1, 2 and 3 word sequences. Sorting hides the order they appear in.

const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

function hash(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return (h ^ (h >>> 24)) & 0xffffff
}

const sequences = (w: string[], size: number) =>
  Array.from({ length: Math.max(w.length - size + 1, 0) }, (_, i) => w.slice(i, i + size).join(' '))

export function fingerprint(texts: string[]): number[] {
  const all = texts.flatMap((t) => [1, 2, 3].flatMap((size) => sequences(words(t), size)))
  return [...new Set(all.map(hash))].sort((a, b) => a - b)
}

export function hasPhrase(print: Set<number>, phrase: string): boolean {
  const w = words(phrase)
  return w.length > 0 && sequences(w, Math.min(w.length, 3)).every((s) => print.has(hash(s)))
}

export const containsPhrase = (text: string, phrase: string) =>
  ` ${words(text).join(' ')} `.includes(` ${words(phrase).join(' ')} `)
