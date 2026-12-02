// Fixed vault names and domain terms (AD-2). Defined once, used everywhere.
export const ADVENTURES_DIR = 'Aventures'
export const SESSIONS_DIR = 'Séances'
export const PREPARATION_FILE = 'Préparation.md'

/** Title given to the implicit part that holds `##` scenes written before any `#`. */
export const IMPLICIT_PART_TITLE = '(sans partie)'

/** Value of the `type` property of a session preparation (AD-5). */
export const PREPARATION_TYPE = 'preparation'

/** Callout types recognized in a preparation (AD-4), compared by entity key. */
export const CALLOUT_KINDS = ['lire', 'pnj', 'secret', 'stats', 'rencontres', 'regle', 'hors-source'] as const
export type CalloutKind = (typeof CALLOUT_KINDS)[number]

/** Kind given to a callout whose type is not in `CALLOUT_KINDS`; its original type stays visible. */
export const GENERIC_CALLOUT_KIND = 'generique'
