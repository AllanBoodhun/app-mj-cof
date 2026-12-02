import { describe, expect, it } from 'vitest'
import { parseSessionFolderName } from './sessions'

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
