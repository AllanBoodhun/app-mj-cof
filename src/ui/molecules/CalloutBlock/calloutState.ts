import type { Callout } from '../../../domain/preparation'
import type { BadgeTone } from '../../atoms/KindBadge'
import { CALLOUT_BADGE_LABELS } from '../../labels'

export type CalloutKindName = Callout['kind']

/** Badge colour of each callout type (DESIGN.md, Components: Bloc typé); its text is in the labels. */
const TONES: Record<Exclude<CalloutKindName, 'generique'>, BadgeTone> = {
  lire: 'read-aloud',
  pnj: 'npc',
  secret: 'secret',
  stats: 'stats',
  'hors-source': 'off-source',
  rencontres: 'encounters',
  regle: 'rule',
}

/** Types folded by default (EXPERIENCE.md); every other type, generic ones included, starts open. */
const FOLDED_BY_DEFAULT: ReadonlySet<CalloutKindName> = new Set(['pnj', 'secret', 'stats', 'hors-source'])

/** Badge of a callout; a generic callout shows its original type in a neutral badge. */
export function calloutBadge(kind: CalloutKindName, rawKind: string): { label: string; tone: BadgeTone } {
  if (kind === 'generique') return { label: rawKind.toLocaleUpperCase('fr'), tone: 'neutral' }
  return { label: CALLOUT_BADGE_LABELS[kind], tone: TONES[kind] }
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
