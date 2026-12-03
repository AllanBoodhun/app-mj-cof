import { ADVENTURE_FILE, ADVENTURES_DIR, GRIMOIRE_DIR } from '../glossary'
import { nameKey, sameName } from '../names'
import { isMarkdownFile, pathSegments } from '../paths'
import type { AdventureCandidate, AdventureChoice, VaultDiagnostic, VaultFile } from './model'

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
