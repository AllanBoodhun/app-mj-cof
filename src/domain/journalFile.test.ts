import { describe, expect, it } from 'vitest'
import { journalDuplicates, pickJournal, type JournalCandidate } from './journalFile'

const file = (id: string, name: string, created?: string, journalMark?: boolean): JournalCandidate => ({
  id,
  name,
  isFolder: false,
  ...(created ? { created } : {}),
  ...(journalMark ? { journalMark } : {}),
})
const ids = (entries: JournalCandidate[]) => entries.map((e) => e.id)

describe('pickJournal', () => {
  it('Création: no journal in a folder without one', () => {
    expect(pickJournal([file('p', 'Préparation.md')])).toEqual({ journal: undefined, duplicates: [] })
  })

  it('Marque posée: an unmarked Journal.md, found by its name only', () => {
    const journal = file('j', 'journal.md ')
    expect(pickJournal([file('p', 'Préparation.md'), journal])).toEqual({ journal, duplicates: [] })
  })

  it('never takes a folder named Journal.md', () => {
    expect(pickJournal([{ id: 'd', name: 'Journal.md', isFolder: true }]).journal).toBeUndefined()
  })

  it('Renommé: the marked file wins whatever its name, an unmarked Journal.md beside it is a duplicate', () => {
    const renamed = file('n', 'Notes.md', '2026-12-13T20:00:00.000Z', true)
    const plain = file('j', 'Journal.md', '2026-12-01T20:00:00.000Z')
    const { journal, duplicates } = pickJournal([plain, renamed, file('p', 'Préparation.md')])
    expect(journal).toBe(renamed)
    expect(ids(duplicates)).toEqual(['j'])
  })

  it('Deux marqués: the oldest wins; at the same date, the smaller ID', () => {
    const a = file('b', 'A.md', '2026-12-01T10:00:00.000Z', true)
    const b = file('a', 'B.md', '2026-12-02T10:00:00.000Z', true)
    expect(pickJournal([b, a])).toEqual({ journal: a, duplicates: [b] })
    const same = file('a', 'Journal (1).md', '2026-12-01T10:00:00.000Z', true)
    expect(pickJournal([a, same])).toEqual({ journal: same, duplicates: [a] })
  })

  it('Deux par nom: the oldest Journal.md wins; an entry without a date comes after the dated ones', () => {
    const undated = file('0', 'Journal.md')
    const old = file('z', 'Journal.md', '2026-11-01T10:00:00.000Z')
    const recent = file('y', 'journal.md', '2026-12-01T10:00:00.000Z')
    const { journal, duplicates } = pickJournal([undated, recent, old])
    expect(journal).toBe(old)
    expect(ids(duplicates)).toEqual(['y', '0'])
    expect(pickJournal([file('b', 'Journal.md'), file('a', 'Journal.md')]).journal?.id).toBe('a')
  })

  it('ignores an unmarked copy that is not named Journal.md', () => {
    expect(pickJournal([file('j', 'Journal.md'), file('c', 'Journal (1).md')])).toEqual({ journal: file('j', 'Journal.md'), duplicates: [] })
  })
})

describe('journalDuplicates', () => {
  it('names the session folder and the journal the notes go to', () => {
    const entries = [file('a', 'Notes.md', '2026-12-01T10:00:00.000Z', true), file('b', 'Journal.md', '2026-12-02T10:00:00.000Z')]
    expect(journalDuplicates('Aventures/A/Séances/02 - B', entries)).toEqual({
      message: 'Journaux en double : les notes vont dans « Notes.md »',
      path: 'Aventures/A/Séances/02 - B',
    })
  })

  it('says nothing for a single journal or none', () => {
    expect(journalDuplicates('x', [file('j', 'Journal.md')])).toBeNull()
    expect(journalDuplicates('x', [])).toBeNull()
  })
})
