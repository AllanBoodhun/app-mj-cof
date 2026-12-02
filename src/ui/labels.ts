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

/** Name of a scene by its rank in the session, as the reading column titles it. */
export const sceneLabel = (number: number) => `Scène ${number}`
/** Badge of the scene being played in the outline (DESIGN.md: playing-tag). */
export const PLAYING_TAG_LABEL = 'en cours'
/** Mark of the scenes before the one being played (DESIGN.md: outline-step-done). */
export const DONE_MARK = '✔'
/** Accessible name of the progress bar under the session heading. */
export const SCENE_PROGRESS_LABEL = 'Scène en cours dans la séance'
/** Button of the reading banner: marks the scene read as the scene being played. */
export const PLAY_SCENE_LABEL = '▶ Jouer cette scène'
/** Button of the « tu lis ailleurs » reminder: scrolls back to the scene being played. */
export const RETURN_LABEL = '↩ Revenir'
/** Shown when no scene is being played (none marked yet, or the scene left the preparation). */
export const NO_PLAYING_SCENE_LABEL = 'Aucune scène en cours'
/** Shown in a tab that does not lead the session (AD-10). */
export const READ_ONLY_LABEL = 'Une autre fenêtre mène la séance.'
/** Where the reading is before the first scene. */
export const BEFORE_FIRST_SCENE_LABEL = 'Avant la première scène'
/** Between a part and its scene in the reading banner. */
export const PATH_SEPARATOR = ' › '
/** Between the rank and the title of a scene. */
export const TITLE_SEPARATOR = ' — '
/** Between two statuses on the same line. */
export const STATUS_SEPARATOR = ' · '
/** Start of the « tu lis ailleurs » reminder. */
export const AWAY_READING_LABEL = 'Tu lis '
/** Before the scene read in the reminder (« Tu lis la Scène 1 »). */
export const AWAY_SCENE_ARTICLE = 'la '
/** Where the reading is, in the reminder, before the first scene. */
export const READING_PREAMBLE_LABEL = 'le début de la préparation'
/** Between the place read and the scene played in the reminder. */
export const AWAY_PLAYING_LABEL = ' · scène en cours : '

/** Bottom line of the outline after a successful refresh from Drive (lot 10), e.g. « Actualisé à 21:07 ». */
export const refreshedAtLabel = (date: Date) =>
  `Actualisé à ${date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
/** Bottom line of the outline once the Google token expired: refreshing waits for a new sign-in. */
export const REFRESH_PAUSED_LABEL = 'Actualisation en pause'
/** Button next to « Actualisation en pause ». */
export const RECONNECT_LABEL = 'Se reconnecter'

/** Name of a session, e.g. « Séance 05 · Le pont » (AD-10: the integer `NN`, shown on two digits). */
export const sessionLabel = (number: number, title: string) => {
  const label = `Séance ${String(number).padStart(2, '0')}`
  return title ? `${label}${STATUS_SEPARATOR}${title}` : label
}
/** Accessible name of the list of sessions of the picker (lot 6). */
export const SESSION_PICKER_LABEL = 'Choisir la séance à ouvrir'
/** Mark of the session the application proposes in the picker (AD-10). */
export const PROPOSED_SESSION_TAG = 'proposée'
/** Mark of a session that has a `Compte-rendu.md` in the picker. */
export const PLAYED_SESSION_TAG = 'jouée'
/** Shown under the session heading when the kept session left the vault (AD-10). */
export const missingSessionLabel = (number: number) =>
  `Séance ${String(number).padStart(2, '0')} introuvable : séance proposée ouverte`
