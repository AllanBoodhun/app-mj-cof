import { journalLines } from './journal'
import { pickJournal, type JournalCandidate } from './journalFile'
import { ADVENTURE_FILE, GRIMOIRE_DIR, LAST_EVENT_SECTION, OPEN_THREADS_SECTION, PREPARATION_FILE, REPORT_FILE, SESSIONS_DIR } from './glossary'
import { entityKey, sameName } from './names'
import { pathSegments, withoutMarkdownExtension } from './paths'
import { analyzePreparation, analyzePreparationWithOutline, sheetSection } from './preparation'
import { parseSessionFolderName } from './sessions'
import { adventureOf, isInScope } from './vault/adventure'
import type { AdventureRecap, EntitySheet, RuleSheet, VaultFile, VaultModel, VaultSession } from './vault/model'
import { readRule } from './vault/rules'
import { homonyms, readSheet } from './vault/sheets'

// The vault model (AD-6). This file is the door of the domain: the modules
// of `vault/` are reached through it only.
export type * from './vault/model'
export { chooseAdventure, isInScope } from './vault/adventure'

const byName = (a: string, b: string) => a.localeCompare(b, 'fr')

/**
 * Builds the vault model from raw files (AD-6): the adventure, its sessions
 * with their analysed preparation and report, its sheets, the rules of the
 * grimoire (their keys and their rule sheets), and diagnostics. Total: never throws.
 */
export function buildVaultModel(files: readonly VaultFile[]): VaultModel {
  const { adventure, diagnostics } = adventureOf(files)
  const sessions = new Map<string, VaultSession>()
  const sheets: EntitySheet[] = []
  const ruleKeys = new Set<string>()
  const rules: RuleSheet[] = []
  const unnumbered = new Set<string>()
  const journals = new Map<VaultSession, Array<JournalCandidate & { text: string }>>()
  if (adventure === null) return { adventure, sessions: [], sheets: [], ruleKeys: [], rules: [], diagnostics }
  let recap: AdventureRecap = { lastEvent: [], threads: [] }

  // Files are visited by path so that diagnostics come in a stable order.
  for (const { path, text, id, created, journalMark } of [...files].sort((a, b) => byName(a.path, b.path))) {
    const segments = pathSegments(path)
    if (!isInScope(path, adventure)) continue
    if (sameName(segments[0], GRIMOIRE_DIR)) {
      ruleKeys.add(entityKey(withoutMarkdownExtension(segments.at(-1) ?? '')))
      const read = readRule(segments, path.normalize('NFC'), text)
      if (read) rules.push(read.rule)
      diagnostics.push(...(read?.diagnostics ?? []))
      continue
    }
    if (segments.length === 3 && sameName(segments[2], ADVENTURE_FILE)) {
      recap = { lastEvent: sheetSection(text, LAST_EVENT_SECTION), threads: sheetSection(text, OPEN_THREADS_SECTION) }
    }
    const sheet = readSheet(segments, path.normalize('NFC'), text)
    if (sheet) sheets.push(sheet)
    if (segments.length !== 5 || !sameName(segments[2], SESSIONS_DIR)) continue
    const [, , , folder, file] = segments
    const info = parseSessionFolderName(folder)
    if (!info) {
      const folderPath = segments.slice(0, 4).join('/')
      if (!unnumbered.has(folderPath)) {
        diagnostics.push({ message: 'Dossier de séance sans numéro (attendu : « NN - Titre »)', path: folderPath })
      }
      unnumbered.add(folderPath)
      continue
    }
    const session = sessions.get(folder) ?? { ...info, folder, hasPreparation: false, hasReport: false, journal: [] }
    sessions.set(folder, session)
    const candidates = journals.get(session) ?? []
    journals.set(session, [...candidates, { id: id ?? path, name: file, isFolder: false, created, journalMark, text }])
    if (sameName(file, REPORT_FILE)) {
      // Links, `pnj` callouts and content matter: the preparation diagnostics do not apply to a report.
      const content = analyzePreparation(text).preparation
      Object.assign(session, { hasReport: true, report: { links: content.links, npcs: content.npcs, content } })
    }
    if (sameName(file, PREPARATION_FILE)) {
      const { analysis, outline } = analyzePreparationWithOutline(text)
      Object.assign(session, { hasPreparation: true, preparation: analysis, outline })
    }
  }
  // The same rule as the writing (story 3.12): the marked file, else `Journal.md`, the oldest of them.
  for (const [session, candidates] of journals) session.journal = journalLines(pickJournal(candidates).journal?.text ?? '')
  diagnostics.push(...homonyms(sheets))
  return {
    adventure,
    sessions: [...sessions.values()].sort((a, b) => a.number - b.number),
    sheets,
    ruleKeys: [...ruleKeys],
    rules,
    recap,
    diagnostics,
  }
}

/** « Jouée » for the proposal (AD-10): the session has a `Compte-rendu.md`, whatever it holds. */
const hasReportFile = (session: VaultSession) => session.hasReport

/** « Jouée » for the home (AD-10): the journal has a line, or the report has content (a preamble or parts). */
const hasPlayedTrace = ({ journal, report }: VaultSession) =>
  journal.length > 0 || (report !== undefined && (report.content.preamble.length > 0 || report.content.parts.length > 0))

/**
 * Session proposed to launch (AD-10): the highest `NN` that has a
 * `Préparation.md` and comes after the last session that has a
 * `Compte-rendu.md`; when there is none, the last prepared session. Never a
 * session without a preparation.
 */
export function proposedSession(model: VaultModel): VaultSession | undefined {
  const lastPlayed = model.sessions.findLast(hasReportFile)?.number ?? Number.NEGATIVE_INFINITY
  return (
    model.sessions.findLast((session) => session.hasPreparation && session.number > lastPlayed) ??
    model.sessions.findLast((session) => session.hasPreparation)
  )
}

/**
 * Last session played (AD-10): the highest `NN` whose journal has a line, or
 * whose `Compte-rendu.md` has content (a preamble or parts). Only the home reads it.
 */
export function lastPlayedSession(model: VaultModel): VaultSession | undefined {
  return model.sessions.findLast(hasPlayedTrace)
}
