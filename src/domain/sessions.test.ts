import { describe, expect, it } from 'vitest'
import { parseSessionFolderName, pickLatestSession } from './sessions'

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

describe('pickLatestSession', () => {
  it('takes the highest NN compared as an integer and ignores unnumbered names', () => {
    const latest = pickLatestSession([
      { name: '02 - x' },
      { name: '10 - y' },
      { name: 'Notes' },
      { name: '09 - z' },
    ])
    expect(latest).toMatchObject({ name: '10 - y', number: 10, title: 'y' })
  })

  it('returns null when nothing is numbered', () => {
    expect(pickLatestSession([{ name: 'Notes' }])).toBeNull()
  })
})
