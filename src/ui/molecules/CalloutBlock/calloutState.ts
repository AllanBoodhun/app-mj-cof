import type { Callout } from '../../../domain/preparation'
import type { BadgeTone } from '../../atoms/KindBadge'

export type CalloutKindName = Callout['kind']

/** Badge text and colour of each callout type (DESIGN.md, Components: Bloc typé). */
const BADGES: Record<Exclude<CalloutKindName, 'generique'>, { label: string; tone: BadgeTone }> = {
  lire: { label: 'À LIRE', tone: 'read-aloud' },
  pnj: { label: 'PNJ', tone: 'npc' },
  secret: { label: 'SECRET MJ', tone: 'secret' },
  stats: { label: 'STATS', tone: 'stats' },
  'hors-source': { label: 'HORS SOURCE', tone: 'off-source' },
  rencontres: { label: 'RENCONTRES', tone: 'encounters' },
  regle: { label: 'RÈGLE', tone: 'rule' },
}

/** Types folded by default (EXPERIENCE.md); every other type, generic ones included, starts open. */
const FOLDED_BY_DEFAULT: ReadonlySet<CalloutKindName> = new Set(['pnj', 'secret', 'stats', 'hors-source'])

/** Badge of a callout; a generic callout shows its original type in a neutral badge. */
export function calloutBadge(kind: CalloutKindName, rawKind: string): { label: string; tone: BadgeTone } {
  if (kind === 'generique') return { label: rawKind.toLocaleUpperCase('fr'), tone: 'neutral' }
  return BADGES[kind]
}

/** Opening state when the screen opens: Obsidian's `+` / `-` wins over the default of the type. */
export function initialOpen(kind: CalloutKindName, folded: boolean | null): boolean {
  if (folded !== null) return !folded
  return !FOLDED_BY_DEFAULT.has(kind)
}

/** A click on the header, Enter or Space opens a closed callout and closes an open one. */
export function toggleOpen(open: boolean): boolean {
  return !open
}
