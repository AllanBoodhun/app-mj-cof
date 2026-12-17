import { describe, expect, it } from 'vitest'
import { buildVaultModel, lastPlayedSession, type VaultFile } from './vault'

// The last session played (AD-10, story 3.9).

const S = 'Aventures/La Crypte/Séances'
const NOTE = '- 21:12 · La porte · Une note. ^nk3fb02'
const lastPlayed = (files: VaultFile[]) => lastPlayedSession(buildVaultModel(files))?.number

describe('lastPlayedSession (story 3.9)', () => {
  it('Journal seul: a session with a journal and no report is played', () => {
    expect(
      lastPlayed([
        { path: `${S}/02 - B/Compte-rendu.md`, text: 'Le groupe a fui.' },
        { path: `${S}/03 - C/Journal.md`, text: NOTE },
      ]),
    ).toBe(3)
  })

  it('Compte-rendu vide: a report with only its properties does not count', () => {
    expect(
      lastPlayed([
        { path: `${S}/02 - B/Compte-rendu.md`, text: '# Partie\n\nLe groupe a fui.' },
        { path: `${S}/03 - C/Compte-rendu.md`, text: '---\ntype: compte-rendu\n---\n' },
        { path: `${S}/03 - C/Journal.md`, text: '---\ntype: journal\n---\n\n' },
      ]),
    ).toBe(2)
  })

  it('Dernière jouée sans notes: the session with a report is the last played, with no journal line', () => {
    const model = buildVaultModel([
      { path: `${S}/02 - B/Journal.md`, text: NOTE },
      { path: `${S}/03 - C/Compte-rendu.md`, text: 'Le groupe a fui.' },
    ])
    expect(lastPlayedSession(model)?.number).toBe(3)
    expect(lastPlayedSession(model)?.journal).toEqual([])
  })

  it('Titres seuls: a report with only titles has content, so it counts', () => {
    expect(lastPlayed([{ path: `${S}/03 - C/Compte-rendu.md`, text: '# Partie\n## Scène' }])).toBe(3)
  })

  it('Aucune séance jouée: none', () => {
    expect(lastPlayed([{ path: `${S}/01 - A/Préparation.md`, text: '# P' }])).toBeUndefined()
    expect(lastPlayed([])).toBeUndefined()
  })
})
