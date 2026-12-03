import { CHARACTERS_DIR, FACTIONS_DIR, PC_ROLE, PLACES_DIR, SHEET_META_KEYS } from '../glossary'
import { entityKey, sameName } from '../names'
import { withoutMarkdownExtension } from '../paths'
import { analyzeSheet, propertyInlines } from '../preparation'
import type { EntitySheet, SheetKind, VaultDiagnostic } from './model'

const SHEET_DIRS: readonly [string, (properties: Record<string, unknown>) => SheetKind][] = [
  [CHARACTERS_DIR, (properties) => (properties.role === PC_ROLE ? 'pc' : 'npc')],
  [PLACES_DIR, () => 'place'],
  [FACTIONS_DIR, () => 'faction'],
]

/** Reads a sheet of `Personnages/`, `Lieux/` or `Factions/`, or returns null for any other file. */
export function readSheet(segments: string[], path: string, text: string): EntitySheet | null {
  if (segments.length !== 4) return null
  const kindOf = SHEET_DIRS.find(([dir]) => sameName(segments[2], dir))?.[1]
  if (!kindOf) return null
  const { properties, blocks } = analyzeSheet(text)
  const name = withoutMarkdownExtension(segments[3])
  const resume = properties.resume
  const summary = typeof resume === 'string' && resume.trim() ? resume.replace(/\s+/g, ' ').trim() : undefined
  const meta = SHEET_META_KEYS.map((key) => ({ key, value: propertyInlines(properties[key]) })).filter(
    (m) => m.value.length > 0,
  )
  return { key: entityKey(name), name, kind: kindOf(properties), ...(summary ? { summary } : {}), meta, blocks, path }
}

/** One diagnostic per entity key held by several sheets (AD-6: homonyms). */
export function homonyms(sheets: readonly EntitySheet[]): VaultDiagnostic[] {
  const byKey = new Map<string, EntitySheet[]>()
  for (const sheet of sheets) byKey.set(sheet.key, [...(byKey.get(sheet.key) ?? []), sheet])
  return [...byKey.values()]
    .filter((same) => same.length > 1)
    .map((same) => ({ message: `Fiches homonymes : ${same.map((s) => s.path).join(', ')}`, path: same[0].path }))
}
