import { describe, expect, it } from 'vitest'
import { type Bookmark, exportBookmarks, loadBookmarks, mergeBookmarks, parseBookmarks, saveBookmarks } from '../src/storage'

const mark = (id: string): Bookmark => ({ id, number: 'B1.01', clause: null, title: 'Bats', document: 'Handbook' })

describe('bookmarks', () => {
  it('survive export and import', () => {
    expect(parseBookmarks(exportBookmarks([mark('a'), mark('b')]))).toEqual([mark('a'), mark('b')])
  })
  it('reject malformed files and drop unknown fields and repeats', () => {
    const wrap = (b: unknown) => JSON.stringify({ bookmarks: b })
    for (const bad of ['', 'nope', 'null', '[]', wrap('x'), wrap([null]), wrap([{ id: 1 }]), wrap([{ ...mark('a'), title: 'x'.repeat(301) }])]) {
      expect(parseBookmarks(bad)).toBeNull()
    }
    expect(parseBookmarks(wrap([{ ...mark('a'), url: 'javascript:1' }, mark('a')]))).toEqual([mark('a')])
  })
  it('merge without repeats', () => {
    expect(mergeBookmarks([mark('a')], [mark('a'), mark('b')])).toHaveLength(2)
  })
  it('cope with no storage at all', () => {
    expect(loadBookmarks()).toEqual([])
    expect(saveBookmarks([])).toBe(false)
  })
})
