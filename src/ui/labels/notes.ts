// Notes bar under the reading (EXPERIENCE.md, Component Patterns: Barre de notes).
import type { NoteFailureKind } from '../../app/session'
import { sessionLabel, STATUS_SEPARATOR } from './common'

/** Accessible name of the field of the notes bar. */
export const NOTE_FIELD_LABEL = 'Note de séance'
/** Placeholder of the field of the notes bar. */
export const NOTE_PLACEHOLDER = 'Note la suite… Entrée pour l’enregistrer'
/** Toggle of the notes bar: the next note is marked `#regle-maison`. */
export const NOTE_HOUSE_RULE = 'Règle maison'
/** Status of the bar while a note is sent. */
export const NOTE_SENDING = 'Envoi…'
/** Status of the bar once the note is read back in the journal. */
export const NOTE_SAVED = 'Noté.'
/** Status of the bar when the note is kept on the device, offline or without answer from Drive. */
export const NOTE_WAITING_NETWORK = 'Gardé, en attente du réseau.'
/** Status of the bar when the note is kept on the device after any other failure; the status line says why. */
export const NOTE_WAITING_SEND = 'Gardé, envoi en attente.'
/** Before the scene a note goes to, e.g. « rattaché à La porte scellée ». */
export const NOTE_ATTACHED_TO = 'rattaché à'
/** Where a note goes without a scene being played, as the journal writes it. */
export const NOTE_OFF_SCENE = 'hors scène'

/** Why a note was not saved, one per kind of failure (EXPERIENCE.md, Voice and Tone). */
export const NOTE_FAILURE_REASONS: Record<NoteFailureKind, string> = {
  offline: 'le grimoire est hors de portée (hors ligne ou sans réponse)',
  'auth-expired': 'ta session Google a expiré',
  'rate-limited': 'Google demande une pause',
  'not-found': 'journal introuvable, ou note absente du journal à la relecture',
  forbidden: 'l’écriture dans le journal est refusée',
  storage: 'l’appareil n’a pas pu la garder',
}

/** Status of the bar when the note could not be kept: the text stays, Enter tries the same note again. */
export const noteFailedLabel = (kind: NoteFailureKind) =>
  `Note non enregistrée : ${NOTE_FAILURE_REASONS[kind]}. Entrée pour réessayer.`

/** Where the next note goes, e.g. « Séance 02 · rattaché à La porte scellée » or « Séance 02 · hors scène ». */
export const noteTargetLabel = (sessionNumber: number, sceneTitle: string | null) =>
  `${sessionLabel(sessionNumber, '')}${STATUS_SEPARATOR}${sceneTitle === null ? NOTE_OFF_SCENE : `${NOTE_ATTACHED_TO} ${sceneTitle}`}`
