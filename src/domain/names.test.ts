import { describe, expect, it } from 'vitest'
import { entityKey, nameKey } from './names'
import { sameName, sameSceneTitle, sceneTitleKey } from './names'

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

describe('the three name keys — matrix', () => {
  it('entityKey: same key for case, accents, Unicode form and edge spaces; another name differs', () => {
    const key = entityKey('Zéphine')
    for (const name of ['zephine', 'ZÉPHINE', 'Ze\u0301phine', '  Zéphine  ']) expect(entityKey(name)).toBe(key)
    expect(entityKey('Zéphina')).not.toBe(key)
  })

  it('nameKey: equal for case and edge spaces, keeps accents', () => {
    expect(sameName('Séances', 'séances  ')).toBe(true)
    expect(nameKey('Séances')).toBe('séances')
    expect(sameName('Séances', 'Seances')).toBe(false)
  })

  it('sceneTitleKey: edge spaces and Unicode form ignored, case kept', () => {
    expect(sameSceneTitle('Le pont', 'Le pont  ')).toBe(true)
    expect(sameSceneTitle('Le pont', 'le pont')).toBe(false)
    expect(sceneTitleKey('Le de\u0301part')).toBe('Le départ')
  })
})
