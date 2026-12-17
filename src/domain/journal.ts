import { HOUSE_RULE_TAG, JOURNAL_TYPE, OFF_SCENE_TITLE } from './glossary'
import { twoDigits } from './twoDigits'

// The journal line format of AD-9, written and read by this module only:
// `- HH:MM · <scene title> · <text>[ #regle-maison] ^n<id>`.

/** A note as written in `Journal.md`. Every field is fixed when the note is taken (AD-9). */
export interface JournalNote {
  /** Block ID without its caret: `n` then base-36 characters, e.g. `nk3f9a1`. */
  id: string
  /** Local time the note was taken, `HH:MM`. */
  time: string
  /** Plain title of the scene being played, or `(hors scène)`. */
  scene: string
  text: string
  /** Marked `#regle-maison`. */
  houseRule?: boolean
}

/** One line of a journal: a note in the format, or any other line, kept as written. */
export type JournalLine = { kind: 'note'; note: JournalNote } | { kind: 'raw'; text: string }

const SEPARATOR = ' · '
const TIME = /^\d{2}:\d{2}$/
const TRAILING_ID = / \^(n[0-9a-z]+)$/

/** Line breaks and tabs become spaces, so that a note always stays on one line. */
const oneLine = (text: string) => text.replace(/[\r\n\t]+/g, ' ').trim()

/** Plain scene title as written in a line (AD-9): one line, ` · ` becomes ` – `; `(hors scène)` when there is none. */
export function cleanSceneTitle(title: string | null | undefined): string {
  // Every ` ·` before a space or the end, so that no separator is left, even overlapping or trailing.
  const clean = oneLine(title ?? '').replace(/ ·(?= |$)/g, ' –').trim()
  return clean || OFF_SCENE_TITLE
}

/** Text of a note as written in a line (AD-9): line breaks become spaces; ` · ` is kept. */
export function cleanNoteText(text: string): string {
  return oneLine(text)
}

/** The journal line of a note. The fields are cleaned again, which changes nothing in a frozen note. */
export function formatJournalLine(note: JournalNote): string {
  const tag = note.houseRule ? ` ${HOUSE_RULE_TAG}` : ''
  return `- ${note.time}${SEPARATOR}${cleanSceneTitle(note.scene)}${SEPARATOR}${cleanNoteText(note.text)}${tag} ^${note.id}`
}

/**
 * Reads a journal line (AD-9): split on the first two ` · `, then the ID and
 * the tag are taken from the end. Never throws: any other line is `raw`.
 */
export function parseJournalLine(line: string): JournalLine {
  const raw: JournalLine = { kind: 'raw', text: line }
  const body = line.replace(/\r$/, '')
  if (!body.startsWith('- ')) return raw
  const first = body.indexOf(SEPARATOR)
  const second = first < 0 ? -1 : body.indexOf(SEPARATOR, first + SEPARATOR.length)
  if (second < 0) return raw
  const time = body.slice(2, first)
  const id = TRAILING_ID.exec(body)?.[1]
  if (!TIME.test(time) || !id) return raw
  let text = body.slice(second + SEPARATOR.length, body.length - id.length - 2)
  const houseRule = text === HOUSE_RULE_TAG || text.endsWith(` ${HOUSE_RULE_TAG}`)
  if (houseRule) text = text.slice(0, -HOUSE_RULE_TAG.length).trimEnd()
  const note: JournalNote = { id, time, scene: body.slice(first + SEPARATOR.length, second), text }
  if (houseRule) note.houseRule = true
  return { kind: 'note', note }
}

/**
 * Every line of a journal (AD-9), in the order of the file: its properties
 * (`---` … `---` at the top) and its blank lines left out, each other line read
 * by `parseJournalLine`, a line not in the format kept as written.
 */
export function journalLines(text: string): JournalLine[] {
  const lines = text.split('\n').map((line) => line.replace(/\r$/, ''))
  let start = 0
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((line, index) => index > 0 && line.trim() === '---')
    if (end > 0) start = end + 1
  }
  return lines.slice(start).filter((line) => line.trim() !== '').map(parseJournalLine)
}

/** Whether the journal text already holds the note of ID `id`. */
export function hasNote(text: string, id: string): boolean {
  return text.split('\n').some((line) => {
    const parsed = parseJournalLine(line)
    return parsed.kind === 'note' && parsed.note.id === id
  })
}

/** Text of a new journal (AD-5): its properties, then an empty line. `seance` is a two-digit string. */
export function journalHeader(sessionNumber: number): string {
  return `---\ntype: ${JOURNAL_TYPE}\nseance: "${twoDigits(sessionNumber)}"\n---\n\n`
}

/**
 * The journal of session `sessionNumber` with the note's line added at the
 * end, every line before kept as it is; the same text when the note's ID is
 * already there. A new or empty journal first gets its properties (AD-5).
 */
export function appendLine(text: string, note: JournalNote, sessionNumber: number): string {
  if (hasNote(text, note.id)) return text
  const base = text.trim() === '' ? journalHeader(sessionNumber) + text : text
  const eol = base.includes('\r\n') ? '\r\n' : '\n'
  const head = base.endsWith('\n') ? base : base + eol
  return `${head}${formatJournalLine(note)}${eol}`
}

/**
 * The journal with the lines of `notes` added at the end, in their order (AD-9):
 * a note whose ID is already there, in the text or earlier in `notes`, is skipped.
 */
export function appendLines(text: string, notes: readonly JournalNote[], sessionNumber: number): string {
  return notes.reduce((next, note) => appendLine(next, note, sessionNumber), text)
}
