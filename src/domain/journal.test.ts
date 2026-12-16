import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  appendLine,
  appendLines,
  cleanNoteText,
  cleanSceneTitle,
  formatJournalLine,
  hasNote,
  journalHeader,
  journalLines,
  parseJournalLine,
  type JournalNote,
} from './journal'

const JOURNAL = fileURLToPath(
  new URL("../../fixtures/vault-exemple/Aventures/La Crypte d'Essai/Séances/02 - La crypte/Journal.md", import.meta.url),
)
const note: JournalNote = { id: 'nabc123', time: '21:14', scene: 'La porte scellée', text: 'Ils fuient' }

describe('journal lines (AD-9)', () => {
  it('writes the exact format', () => {
    expect(formatJournalLine(note)).toBe('- 21:14 · La porte scellée · Ils fuient ^nabc123')
    expect(formatJournalLine({ ...note, houseRule: true })).toBe(
      '- 21:14 · La porte scellée · Ils fuient #regle-maison ^nabc123',
    )
  })

  it('cleans the scene title and the text', () => {
    expect(cleanSceneTitle(null)).toBe('(hors scène)')
    expect(cleanSceneTitle('  ')).toBe('(hors scène)')
    expect(cleanSceneTitle('Avant · après')).toBe('Avant – après')
    expect(cleanSceneTitle('A · · B')).toBe('A – – B')
    expect(cleanSceneTitle('A · ')).toBe('A –')
    for (const scene of ['A · · B', 'A · ']) {
      const parsed = parseJournalLine(formatJournalLine({ ...note, scene }))
      expect(parsed).toEqual({ kind: 'note', note: { ...note, scene: cleanSceneTitle(scene) } })
    }
    expect(cleanNoteText('Ils fuient\nvers le nord\r\n\tvite ')).toBe('Ils fuient vers le nord vite')
    expect(cleanNoteText('a · b')).toBe('a · b')
    expect(formatJournalLine({ ...note, scene: 'A · B', text: 'x\ny' })).toBe('- 21:14 · A – B · x y ^nabc123')
  })

  it('reads back every line of the example journal', () => {
    const lines = readFileSync(JOURNAL, 'utf8').split('\n')
    const notes = lines.map(parseJournalLine).filter((l) => l.kind === 'note')
    expect(notes.map((l) => l.note)).toEqual([
      { id: 'nk3f9a1', time: '20:41', scene: 'Le cimetière sous la lune', text: 'Deux rats géants, vite réglés.' },
      {
        id: 'nk3fb02',
        time: '21:12',
        scene: 'La porte scellée',
        text: 'Lysandre crochète la serrure du premier coup.',
        houseRule: true,
      },
      { id: 'nk3fc77', time: '21:58', scene: 'La salle du gardien', text: 'Le groupe fuit et barricade la porte.' },
    ])
  })

  it('round-trips a note, a text holding ` · ` included', () => {
    for (const n of [note, { ...note, houseRule: true }, { ...note, text: 'a · b · c' }, { ...note, text: '' }]) {
      expect(parseJournalLine(formatJournalLine(n))).toEqual({ kind: 'note', note: n })
    }
  })

  it('keeps any other line as written, without throwing', () => {
    for (const line of ['', '---', 'type: journal', 'Absent : Bran', '- 21:14 · sans id · texte', '- 9h · a · b ^nx1', '- 21:14 ^nabc']) {
      expect(parseJournalLine(line)).toEqual({ kind: 'raw', text: line })
    }
  })
})

describe('appendLine', () => {
  it('adds the line at the end, keeping every line before', () => {
    const text = '---\ntype: journal\n---\n\n- 20:00 · A · b ^nzzz111\n'
    expect(appendLine(text, note, 2)).toBe(`${text}- 21:14 · La porte scellée · Ils fuient ^nabc123\n`)
  })

  it('ends the last line first when it has no line break', () => {
    expect(appendLine('Absent : Bran', note, 2)).toBe('Absent : Bran\n- 21:14 · La porte scellée · Ils fuient ^nabc123\n')
    expect(appendLine('a\r\nb', note, 2)).toBe('a\r\nb\r\n- 21:14 · La porte scellée · Ils fuient ^nabc123\r\n')
  })

  it('adds nothing when the ID is already there', () => {
    const once = appendLine('', note, 2)
    expect(hasNote(once, note.id)).toBe(true)
    expect(appendLine(once, note, 2)).toBe(once)
    expect(appendLine(once, { ...note, text: 'autre' }, 2)).toBe(once)
  })

  it('starts a new journal with its properties (AD-5)', () => {
    expect(journalHeader(1)).toBe('---\ntype: journal\nseance: "01"\n---\n\n')
    expect(journalHeader(12)).toContain('seance: "12"')
    const line = '- 21:14 · La porte scellée · Ils fuient ^nabc123\n'
    expect(appendLine('', note, 1)).toBe(`${journalHeader(1)}${line}`)
  })

  it('gives an existing but empty journal its properties (AD-5)', () => {
    const line = '- 21:14 · La porte scellée · Ils fuient ^nabc123\n'
    expect(appendLine('\n', note, 3)).toBe(`${journalHeader(3)}\n${line}`)
    expect(appendLine('  ', note, 3)).toBe(`${journalHeader(3)}  \n${line}`)
  })
})

describe('appendLines', () => {
  const two: JournalNote = { id: 'ndef456', time: '21:20', scene: '(hors scène)', text: 'Pause' }
  const three: JournalNote = { id: 'nghi789', time: '21:30', scene: 'La crypte', text: 'Le liche' }

  it('adds every line at the end, in the order given', () => {
    const text = '- 20:00 · A · b ^nzzz111\n'
    expect(appendLines(text, [note, two, three], 2)).toBe(
      `${text}- 21:14 · La porte scellée · Ils fuient ^nabc123\n- 21:20 · (hors scène) · Pause ^ndef456\n- 21:30 · La crypte · Le liche ^nghi789\n`,
    )
  })

  it('skips an ID already there, in the journal or earlier in the list', () => {
    const once = appendLine('', two, 2)
    expect(appendLines(once, [note, two, { ...note, text: 'autre' }], 2)).toBe(
      `${once}- 21:14 · La porte scellée · Ils fuient ^nabc123\n`,
    )
    expect(appendLines(once, [two], 2)).toBe(once)
  })

  it('starts a new journal with its properties once, and changes nothing without notes', () => {
    expect(appendLines('', [note, two], 1)).toBe(`${appendLine('', note, 1)}- 21:20 · (hors scène) · Pause ^ndef456\n`)
    expect(appendLines('x\n', [], 1)).toBe('x\n')
  })
})

describe('journalLines (story 3.13)', () => {
  it('reads every note of the example journal, in order, without its properties', () => {
    const lines = journalLines(readFileSync(JOURNAL, 'utf8'))
    expect(lines.map((line) => (line.kind === 'note' ? line.note.id : line.text))).toEqual(['nk3f9a1', 'nk3fb02', 'nk3fc77'])
    expect(lines[1]).toEqual({
      kind: 'note',
      note: {
        id: 'nk3fb02',
        time: '21:12',
        scene: 'La porte scellée',
        text: 'Lysandre crochète la serrure du premier coup.',
        houseRule: true,
      },
    })
  })

  it('keeps any other line as written, at its place, and leaves out blank lines', () => {
    const text = [
      '---\r\ntype: journal\r\n---\r\n\r\n',
      '- 20:41 · A · Un ^na\r\nPause pizza\r\n   \r\n## Fin\r\n- 21:00 · B · Deux ^nb\r\n',
    ].join('')
    expect(journalLines(text)).toEqual([
      { kind: 'note', note: { id: 'na', time: '20:41', scene: 'A', text: 'Un' } },
      { kind: 'raw', text: 'Pause pizza' },
      { kind: 'raw', text: '## Fin' },
      { kind: 'note', note: { id: 'nb', time: '21:00', scene: 'B', text: 'Deux' } },
    ])
  })

  it('reads a journal without properties from its first line, and gives nothing for an empty one', () => {
    expect(journalLines('Titre\n- 20:41 · A · Un ^na')).toEqual([
      { kind: 'raw', text: 'Titre' },
      { kind: 'note', note: { id: 'na', time: '20:41', scene: 'A', text: 'Un' } },
    ])
    expect(journalLines('')).toEqual([])
    expect(journalLines('---\ntype: journal\n---\n\n')).toEqual([])
  })

  it('keeps every line of an unclosed property block, as nothing in it is a property', () => {
    expect(journalLines('---\ntype: journal')).toEqual([
      { kind: 'raw', text: '---' },
      { kind: 'raw', text: 'type: journal' },
    ])
  })
})
