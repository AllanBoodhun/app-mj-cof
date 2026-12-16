// Adventure home: « Précédemment » and « Lancer la séance » (story 3.8, EXPERIENCE.md, Information Architecture).
import { sessionNumberLabel, STATUS_SEPARATOR } from './common'

/** Title of the recall of the last session, on the home. */
export const PREVIOUSLY_TITLE = 'Précédemment'
/** Source of a block of the home: the file, then its section. */
export const recapSourceLabel = (section: string) => `Aventure.md${STATUS_SEPARATOR}${section}`
export const LAST_EVENT_LABEL = 'Dernier événement'
export const OPEN_THREADS_LABEL = 'Fils en suspens'
/** A block of the home whose section is missing or empty. */
export const emptyRecapLabel = (section: string) => `Rien sous « ${section} » dans Aventure.md pour l’instant.`
/** Above the session picker of the home. */
export const SESSION_TO_LAUNCH_LABEL = 'Séance à lancer'
/** Button of the home, e.g. « Lancer la séance 05 · Le pont »; without a session, « Lancer la séance ». */
export const launchLabel = (number?: number, title = '') => {
  if (number === undefined) return 'Lancer la séance'
  const label = `Lancer la séance ${sessionNumberLabel(number)}`
  return title ? `${label}${STATUS_SEPARATOR}${title}` : label
}
export const NO_SESSION_TO_LAUNCH = 'Aucune séance préparée dans cette aventure : ajoute un Préparation.md pour la lancer.'
/** Link at the top of the outline, back to the adventure home. */
export const BACK_HOME_LABEL = '← Accueil'
/** Source of the block of the notes of the last session played (story 3.9), e.g. « Séance 05 · Journal ». */
export const journalSourceLabel = (number: number) => `Séance ${sessionNumberLabel(number)}${STATUS_SEPARATOR}Journal`
/** Accessible name of the list of the adventures, on the home (story 3.10). */
export const ADVENTURE_MENU_LABEL = 'Aventures du grimoire'
/** Mark of the adventure open, in the list of the adventures. */
export const OPEN_ADVENTURE_TAG = 'ouverte'
/** Note of the list of the adventures, offline: the change reads Drive again (C5, AD-8). */
export const ADVENTURE_NEEDS_NETWORK = "Changer d'aventure demande le réseau."
/** Under the name of the adventure, when the one kept on the device left the vault. */
export const missingAdventureLabel = (kept: string, opened: string) =>
  `L'aventure « ${kept} » n'est plus dans le grimoire : « ${opened} » est ouverte.`
