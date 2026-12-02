// Interface texts shared by several components (EXPERIENCE.md, Voice and Tone).

/** Shown for a `#` heading without text. */
export const UNTITLED_PART_LABEL = '(partie sans titre)'
/** Shown for a `##` heading without text. */
export const UNTITLED_SCENE_LABEL = '(scène sans titre)'

/** Heading of each group of the session panel, in display order (AD-6). */
export const ENTITY_GROUP_LABELS = {
  pc: 'PJ',
  npc: 'PNJ',
  place: 'Lieux',
  faction: 'Factions',
  mentioned: 'Aussi cités',
} as const

/** Shown in the PNJ group of the session panel when the session has none (EXPERIENCE.md, Voice and Tone). */
export const NO_NPC_LABEL = "Aucun PNJ dans cette séance… pour l'instant."

/** Label of each property shown under the summary of a sheet (lot 9). */
export const SHEET_META_LABELS = {
  statut: 'Statut',
  faction: 'Faction',
  lieu: 'Lieu',
} as const

/** Card of a name cited without sheet. */
export const NO_SHEET_LABEL = 'Pas encore de fiche'
/** Before the titles of the scenes that cite a name without sheet. */
export const CITED_IN_LABEL = 'Cité dans'
/** Accessible name of the « ← » button of a card. */
export const BACK_TO_LIST_LABEL = 'Revenir à la liste du panneau'
