import {
  ADVENTURE_FILE,
  ADVENTURES_DIR,
  CHARACTERS_DIR,
  FACTIONS_DIR,
  GRIMOIRE_DIR,
  MARKDOWN_EXTENSION,
  PC_ROLE,
  PLACES_DIR,
  PREPARATION_FILE,
  REPORT_FILE,
  SESSIONS_DIR,
  SHEET_META_KEYS,
  type SheetMetaKey,
} from './glossary'
import { entityKey, nameKey, sameName } from './names'
import {
  analyzePreparation,
  analyzePreparationWithOutline,
  analyzeSheet,
  propertyInlines,
  type Block,
  type Inline,
  type Npc,
  type Outline,
  type PreparationAnalysis,
  type WikiLink,
} from './preparation'
import { parseSessionFolderName } from './sessions'

/** A vault file as the domain sees it: a path relative to the root and its raw text. */
export interface VaultFile {
  path: string
  text: string
}

export interface VaultDiagnostic {
  message: string
  /** File or folder the diagnostic is about, relative to the vault root. */
  path?: string
}

export interface VaultSession {
  /** The integer `NN` of the folder name (AD-2). */
  number: number
  title: string
  /** Name of the session folder, e.g. `02 - Le pont`. */
  folder: string
  hasPreparation: boolean
  hasReport: boolean
  /** Analysis of `Préparation.md`, when there is one. */
  preparation?: PreparationAnalysis
  outline?: Outline
  /** Links and `pnj` callouts of `Compte-rendu.md`, when there is one (AD-6 relations). */
  report?: SessionReport
}

/** What the relations of AD-6 need from a `Compte-rendu.md`: its links and its `pnj` callouts. */
export interface SessionReport {
  links: WikiLink[]
  npcs: Npc[]
}

/** Kind of a sheet of the adventure: character (by its `role`), place or faction. */
export type SheetKind = 'pc' | 'npc' | 'place' | 'faction'

/** A sheet of `Personnages/`, `Lieux/` or `Factions/` of the open adventure (AD-2, AD-5). */
export interface EntitySheet {
  /** Entity key of the file name (AD-6). */
  key: string
  /** File name without its extension, NFC. */
  name: string
  kind: SheetKind
  /** The `resume` property, when it is a non-empty text. */
  summary?: string
  /** `statut`, `faction` and `lieu`, in that order, when they are not blank; their links kept. */
  meta: SheetMeta[]
  /** Body of the sheet, without its properties nor its `#` title. */
  blocks: Block[]
  path: string
}

/** A property of a sheet shown under its summary. */
export interface SheetMeta {
  key: SheetMetaKey
  value: Inline[]
}

/** The single vault model (AD-6), rebuilt from raw texts at every load. */
export interface VaultModel {
  /** Name of the open adventure, or null when the vault has none. */
  adventure: string | null
  /** Sessions of the open adventure, from the lowest `NN` to the highest. */
  sessions: VaultSession[]
  /** Sheets of the open adventure, by path. */
  sheets: EntitySheet[]
  /** Entity keys of the rules of `Grimoire/` (a link to a rule is not an entity). */
  ruleKeys: string[]
  diagnostics: VaultDiagnostic[]
}

export interface AdventureCandidate {
  name: string
  /** True when the folder holds an `Aventure.md` (AD-2). */
  hasAdventureFile: boolean
}

export interface AdventureChoice {
  adventure: string | null
  diagnostics: VaultDiagnostic[]
}

const byName = (a: string, b: string) => a.localeCompare(b, 'fr')

/**
 * Picks the adventure to open (decision of epic 1: a single adventure). An
 * adventure is a folder of `Aventures/` holding an `Aventure.md`; with none,
 * any folder will do. With several, the first by alphabetical order wins.
 */
export function chooseAdventure(candidates: readonly AdventureCandidate[]): AdventureChoice {
  const withFile = candidates.filter((c) => c.hasAdventureFile)
  const eligible = (withFile.length > 0 ? withFile : candidates).map((c) => c.name.normalize('NFC')).sort(byName)
  const adventure = eligible[0] ?? null
  const diagnostics: VaultDiagnostic[] = []
  if (eligible.length > 1) {
    diagnostics.push({
      message: `Plusieurs aventures trouvées (${eligible.join(', ')}) : seule « ${adventure} » est ouverte.`,
      path: ADVENTURES_DIR,
    })
  }
  if (adventure && withFile.length === 0) {
    diagnostics.push({ message: `${ADVENTURE_FILE} manquant`, path: `${ADVENTURES_DIR}/${adventure}` })
  }
  return { adventure, diagnostics }
}

function segmentsOf(path: string): string[] {
  return path.normalize('NFC').split('/').filter(Boolean)
}

/** True for a Markdown file under `Aventures/<adventure>/` or `Grimoire/` (AD-2). */
export function isInScope(path: string, adventure: string | null): boolean {
  const segments = segmentsOf(path)
  const file = segments.at(-1) ?? ''
  if (!file.toLowerCase().endsWith(MARKDOWN_EXTENSION)) return false
  if (segments.length >= 2 && sameName(segments[0], GRIMOIRE_DIR)) return true
  return (
    adventure !== null && segments.length >= 3 && sameName(segments[0], ADVENTURES_DIR) && sameName(segments[1], adventure)
  )
}

function adventureOf(files: readonly VaultFile[]): AdventureChoice {
  const candidates = new Map<string, AdventureCandidate>()
  for (const { path } of files) {
    const [top, name, ...rest] = segmentsOf(path)
    if (!name || rest.length === 0 || !sameName(top, ADVENTURES_DIR)) continue
    const candidate = candidates.get(nameKey(name)) ?? { name, hasAdventureFile: false }
    if (rest.length === 1 && sameName(rest[0], ADVENTURE_FILE)) candidate.hasAdventureFile = true
    candidates.set(nameKey(name), candidate)
  }
  return chooseAdventure([...candidates.values()])
}

const SHEET_DIRS: readonly [string, (properties: Record<string, unknown>) => SheetKind][] = [
  [CHARACTERS_DIR, (properties) => (properties.role === PC_ROLE ? 'pc' : 'npc')],
  [PLACES_DIR, () => 'place'],
  [FACTIONS_DIR, () => 'faction'],
]

/** File name without its `.md` extension. */
function baseName(file: string): string {
  return file.toLowerCase().endsWith(MARKDOWN_EXTENSION) ? file.slice(0, -MARKDOWN_EXTENSION.length) : file
}

/** Reads a sheet of `Personnages/`, `Lieux/` or `Factions/`, or returns null for any other file. */
function readSheet(segments: string[], path: string, text: string): EntitySheet | null {
  if (segments.length !== 4) return null
  const kindOf = SHEET_DIRS.find(([dir]) => sameName(segments[2], dir))?.[1]
  if (!kindOf) return null
  const { properties, blocks } = analyzeSheet(text)
  const name = baseName(segments[3])
  const resume = properties.resume
  const summary = typeof resume === 'string' && resume.trim() ? resume.replace(/\s+/g, ' ').trim() : undefined
  const meta = SHEET_META_KEYS.map((key) => ({ key, value: propertyInlines(properties[key]) })).filter(
    (m) => m.value.length > 0,
  )
  return { key: entityKey(name), name, kind: kindOf(properties), ...(summary ? { summary } : {}), meta, blocks, path }
}

/** One diagnostic per entity key held by several sheets (AD-6: homonyms). */
function homonyms(sheets: readonly EntitySheet[]): VaultDiagnostic[] {
  const byKey = new Map<string, EntitySheet[]>()
  for (const sheet of sheets) byKey.set(sheet.key, [...(byKey.get(sheet.key) ?? []), sheet])
  return [...byKey.values()]
    .filter((same) => same.length > 1)
    .map((same) => ({ message: `Fiches homonymes : ${same.map((s) => s.path).join(', ')}`, path: same[0].path }))
}

/**
 * Builds the vault model from raw files (AD-6): the adventure, its sessions
 * with their analysed preparation and report, its sheets, the rules of the
 * grimoire, and diagnostics. Total: never throws.
 */
export function buildVaultModel(files: readonly VaultFile[]): VaultModel {
  const { adventure, diagnostics } = adventureOf(files)
  const sessions = new Map<string, VaultSession>()
  const sheets: EntitySheet[] = []
  const ruleKeys = new Set<string>()
  const unnumbered = new Set<string>()
  if (adventure === null) return { adventure, sessions: [], sheets: [], ruleKeys: [], diagnostics }

  // Files are visited by path so that diagnostics come in a stable order.
  for (const { path, text } of [...files].sort((a, b) => byName(a.path, b.path))) {
    const segments = segmentsOf(path)
    if (!isInScope(path, adventure)) continue
    if (sameName(segments[0], GRIMOIRE_DIR)) {
      ruleKeys.add(entityKey(baseName(segments.at(-1) ?? '')))
      continue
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
    const session = sessions.get(folder) ?? { ...info, folder, hasPreparation: false, hasReport: false }
    sessions.set(folder, session)
    if (sameName(file, REPORT_FILE)) {
      // Only links and `pnj` callouts matter: the preparation diagnostics do not apply to a report.
      const { links, npcs } = analyzePreparation(text).preparation
      Object.assign(session, { hasReport: true, report: { links, npcs } })
    }
    if (sameName(file, PREPARATION_FILE)) {
      const { analysis, outline } = analyzePreparationWithOutline(text)
      Object.assign(session, { hasPreparation: true, preparation: analysis, outline })
    }
  }
  diagnostics.push(...homonyms(sheets))
  return {
    adventure,
    sessions: [...sessions.values()].sort((a, b) => a.number - b.number),
    sheets,
    ruleKeys: [...ruleKeys],
    diagnostics,
  }
}

/**
 * Session proposed to launch (AD-10): the highest `NN` that has a
 * `Préparation.md` and comes after the last session that has a
 * `Compte-rendu.md`; when there is none, the last prepared session. Never a
 * session without a preparation.
 */
export function proposedSession(model: VaultModel): VaultSession | undefined {
  const lastPlayed = model.sessions.findLast((session) => session.hasReport)?.number ?? Number.NEGATIVE_INFINITY
  return (
    model.sessions.findLast((session) => session.hasPreparation && session.number > lastPlayed) ??
    model.sessions.findLast((session) => session.hasPreparation)
  )
}
