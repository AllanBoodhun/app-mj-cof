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
