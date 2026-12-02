import { describe, expect, it } from 'vitest'
import { changeTouchesScope } from './changes'

const cached = new Set(['preparation', 'grimm'])
const scope = new Set(['root', 'personnages', 'grimoire'])
const touches = (change: Parameters<typeof changeTouchesScope>[0]) => changeTouchesScope(change, cached, scope)

describe('changeTouchesScope', () => {
  it('Ligne ajoutée: a cached file edited in Drive counts', () => {
    expect(touches({ fileId: 'preparation', removed: false, parents: ['seance-02'] })).toBe(true)
  })

  it('Hors portée: a change in another Drive folder does not count', () => {
    expect(touches({ fileId: 'other', removed: false, parents: ['elsewhere'] })).toBe(false)
    expect(touches({ fileId: 'other', removed: false })).toBe(false)
  })

  it('Fichier ajouté: a new file in a folder of the scope counts by its parents', () => {
    expect(touches({ fileId: 'new-sheet', removed: false, parents: ['personnages'] })).toBe(true)
  })

  it('Supprimé: a cached file removed or trashed counts, an unknown removed file does not', () => {
    expect(touches({ fileId: 'grimm', removed: true })).toBe(true)
    expect(touches({ fileId: 'grimm', removed: true, parents: ['personnages'] })).toBe(true)
    expect(touches({ fileId: 'unknown', removed: true })).toBe(false)
  })

  it('a folder of the scope renamed, moved or removed counts', () => {
    expect(touches({ fileId: 'grimoire', removed: false, parents: ['elsewhere'] })).toBe(true)
    expect(touches({ fileId: 'personnages', removed: true })).toBe(true)
  })
})
