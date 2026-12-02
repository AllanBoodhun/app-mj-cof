import { describe, expect, it } from 'vitest'
import { entityKey, nameKey } from './names'

describe('entityKey (AD-6)', () => {
  it('ignores case, accents, Unicode form and extra spaces', () => {
    const decomposed = 'Héloïse  Brume '
    expect(entityKey(decomposed)).toBe('heloise brume')
    expect(entityKey('HÉLOÏSE BRUME')).toBe(entityKey('Héloïse Brume'))
    expect(entityKey('Règle')).toBe('regle')
  })

  it('differs from nameKey, which keeps accents', () => {
    expect(nameKey('Séances')).toBe('séances')
    expect(entityKey('Séances')).toBe('seances')
  })
})
