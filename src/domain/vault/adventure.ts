import { ADVENTURE_FILE, ADVENTURES_DIR, GRIMOIRE_DIR } from '../glossary'
import { nameKey, sameName } from '../names'
import { isMarkdownFile, pathSegments } from '../paths'
import type { AdventureCandidate, AdventureChoice, VaultDiagnostic, VaultFile } from './model'

const byName = (a: string, b: string) => a.localeCompare(b, 'fr')

/**
 * Picks the adventure to open (story 3.10): the one wanted, kept on the device,
 * else the first by alphabetical order. An adventure is a folder of `Aventures/`
 * holding an `Aventure.md`; with none, any folder will do. `adventures` lists the
 * eligible names, sorted; `missing` is the wanted name when it is not among them.
 */
export function chooseAdventure(candidates: readonly AdventureCandidate[], wanted: string | null = null): AdventureChoice {
  const withFile = candidates.filter((c) => c.hasAdventureFile)
  const adventures = (withFile.length > 0 ? withFile : candidates).map((c) => c.name.normalize('NFC')).sort(byName)
  const found = wanted === null ? undefined : adventures.find((name) => sameName(name, wanted))
  const adventure = found ?? adventures[0] ?? null
  const missing = wanted !== null && found === undefined ? wanted : null
  const diagnostics: VaultDiagnostic[] = []
  if (adventure && withFile.length === 0) {
    diagnostics.push({ message: `${ADVENTURE_FILE} manquant`, path: `${ADVENTURES_DIR}/${adventure}` })
  }
  return { adventure, adventures, missing, diagnostics }
}

/** True for a Markdown file under `Aventures/<adventure>/` or `Grimoire/` (AD-2). */
export function isInScope(path: string, adventure: string | null): boolean {
  const segments = pathSegments(path)
  if (!isMarkdownFile(segments.at(-1) ?? '')) return false
  if (segments.length >= 2 && sameName(segments[0], GRIMOIRE_DIR)) return true
  return (
    adventure !== null && segments.length >= 3 && sameName(segments[0], ADVENTURES_DIR) && sameName(segments[1], adventure)
  )
}

/** The adventure of a set of vault files: every folder of `Aventures/` is a candidate. */
export function adventureOf(files: readonly VaultFile[]): AdventureChoice {
  const candidates = new Map<string, AdventureCandidate>()
  for (const { path } of files) {
    const [top, name, ...rest] = pathSegments(path)
    if (!name || rest.length === 0 || !sameName(top, ADVENTURES_DIR)) continue
    const candidate = candidates.get(nameKey(name)) ?? { name, hasAdventureFile: false }
    if (rest.length === 1 && sameName(rest[0], ADVENTURE_FILE)) candidate.hasAdventureFile = true
    candidates.set(nameKey(name), candidate)
  }
  return chooseAdventure([...candidates.values()])
}
