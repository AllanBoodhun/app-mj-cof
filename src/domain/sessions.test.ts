import { describe, expect, it } from 'vitest'
import { parseSessionFolderName, sortSessionsLatestFirst } from './sessions'

describe('parseSessionFolderName', () => {
  it('reads the integer number and the title', () => {
    expect(parseSessionFolderName('02 - Le pont')).toEqual({ number: 2, title: 'Le pont' })
    expect(parseSessionFolderName('100 - Fin')).toEqual({ number: 100, title: 'Fin' })
  })

  it('rejects a name without a leading number', () => {
    expect(parseSessionFolderName('Brouillon')).toBeNull()
    expect(parseSessionFolderName('Séance 3')).toBeNull()
  })
})

describe('sortSessionsLatestFirst', () => {
  it('sorts by NN compared as an integer and drops unnumbered names', () => {
    const sorted = sortSessionsLatestFirst([
      { name: '02 - x' },
      { name: '10 - y' },
      { name: 'Notes' },
      { name: '09 - z' },
    ])
    expect(sorted.map((s) => s.name)).toEqual(['10 - y', '09 - z', '02 - x'])
    expect(sorted[0]).toMatchObject({ number: 10, title: 'y' })
  })

  it('returns an empty list when nothing is numbered', () => {
    expect(sortSessionsLatestFirst([{ name: 'Notes' }])).toEqual([])
  })
})
