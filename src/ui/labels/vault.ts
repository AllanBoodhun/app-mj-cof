// Sign-in, vault folder, vault states and the status line (EXPERIENCE.md, State Patterns).
import type { VaultErrorKind } from '../../app/session'

/** Sign-in screen, shown while nothing is kept on the device. */
export const SIGN_IN_TITLE = 'Connexion'
export const SIGN_IN_EXPLANATION =
  "Connecte-toi avec ton compte Google pour que l'application lise ton vault dans Drive. Elle ne modifie rien."
export const SIGN_IN_WITH_GOOGLE = 'Se connecter avec Google'
/** Any sign-in button while Google answers. */
export const SIGNING_IN = 'Connexion…'
/** Action of « État du grimoire » when Allan reads the cache without being signed in. */
export const SIGN_IN_TO_REFRESH = 'Se connecter pour actualiser'

/** Form of the vault root folder, in « État du grimoire ». */
export const FOLDER_FIELD_LABEL = 'Dossier du vault'
export const FOLDER_FIELD_HINT = "Colle l'adresse du dossier racine dans Drive (…/folders/…) ou son identifiant."
export const FOLDER_FIELD_PLACEHOLDER = 'https://drive.google.com/drive/folders/…'
export const OPEN_FOLDER_LABEL = 'Ouvrir'

// Vault states and failures (EXPERIENCE.md, State Patterns).

/** French, second-person texts for each failure (EXPERIENCE.md, Voice and Tone). */
export const READ_ERRORS: Record<VaultErrorKind, string> = {
  'not-found':
    "Je ne trouve pas ce dossier. Colle l'adresse d'un dossier Drive (…/folders/…) ou son identifiant, et vérifie que ton compte y a accès.",
  'auth-expired': 'Ta session Google a expiré. Reconnecte-toi pour reprendre la lecture.',
  forbidden:
    "Google refuse l'accès à ce dossier : vérifie que ton compte Google y a bien accès. Si Google parle d'application bloquée, reconnecte-toi et note le détail ci-dessous.",
  'rate-limited': 'Google demande une pause : réessaie dans un instant.',
  offline: 'Le grimoire est hors de portée : vérifie ta connexion, puis réessaie.',
}

export const SIGN_IN_ERRORS: Record<VaultErrorKind, string> = {
  'not-found': READ_ERRORS['not-found'],
  'auth-expired':
    "La connexion Google n'a pas abouti : la fenêtre a été fermée ou bloquée, ou Google y a affiché un message de blocage. Dans ce cas, note ce message ; sinon réessaie en autorisant les fenêtres surgissantes pour ce site.",
  forbidden:
    "Google a refusé la connexion. Si Google parle d'application bloquée ou non vérifiée, note le détail ci-dessous.",
  'rate-limited': READ_ERRORS['rate-limited'],
  offline: 'Impossible de joindre Google : vérifie ta connexion, puis réessaie.',
}

export const NO_PREPARATION = 'Aucune préparation trouvée dans ce dossier… pour l’instant.'
export const LOADING = 'On feuillette le grimoire…'

/** Failures after which only a new sign-in can help. */
export const NEEDS_SIGN_IN: ReadonlySet<VaultErrorKind> = new Set(['auth-expired', 'forbidden'])

/** Non-blocking offline signal (EXPERIENCE.md, State Patterns: Hors ligne). */
export const OFFLINE = 'Hors ligne : tu lis la version du grimoire gardée sur cet appareil.'
export const OFFLINE_EMPTY = 'Hors ligne, et rien n’est encore gardé sur cet appareil : reconnecte-toi au réseau pour ouvrir ton vault.'
export const CACHED_NEEDS_SIGN_IN = 'Tu lis la version gardée sur cet appareil. Connecte-toi pour l’actualiser depuis Drive.'
/** Added after a read error when the cached version stays on screen. */
export const CACHE_KEPT = 'En attendant, tu lis la version gardée sur cet appareil.'
export const REFRESHING = 'On feuillette le grimoire pour voir ce qui a changé…'
/** Heading of the list of vault diagnostics (files kept from an older version, several adventures…). */
export const DIAGNOSTICS = 'Points à vérifier dans le vault :'

/** Short texts of the status line above the reading: one line each, the long ones stay in « État du grimoire ». */
export const STATUS_LINE = {
  offline: 'Hors ligne : tu lis la version gardée sur cet appareil.',
  /** Offline, with notes in the outbox of the leading tab. */
  offlineNotes: 'Le grimoire est hors de portée : tes notes attendent le retour du réseau.',
  /** Put before the text when a note has waited more than 5 min. */
  pendingNotes: (count: number) => (count === 1 ? '1 note en attente · ' : `${count} notes en attente · `),
  readErrors: {
    'not-found': 'Dossier du vault introuvable.',
    'auth-expired': 'Ta session Google a expiré.',
    forbidden: 'Google refuse l’accès au dossier.',
    'rate-limited': 'Google demande une pause.',
    offline: 'Le grimoire est hors de portée.',
  } satisfies Record<VaultErrorKind, string>,
  signInError: 'La connexion Google n’a pas abouti.',
  refreshing: 'Actualisation…',
  signedOut: 'Tu lis la version gardée sur cet appareil.',
  diagnostics: (count: number) => (count === 1 ? '1 point à vérifier' : `${count} points à vérifier`),
  upToDate: 'Grimoire à jour',
  /** The outbox of the notes cannot be read on the device: before every other state (C5). */
  storageUnreadable: 'L’appareil ne lit plus ses notes en attente.',
} as const
/** Button of the status line that opens « État du grimoire ». */
export const DETAILS_LABEL = 'Détails'
/** Title of the view of the state of the vault, in the panel or in the reading column. */
export const VAULT_STATUS_TITLE = 'État du grimoire'
/** « État du grimoire » when the vault has nothing to check. */
export const NO_DIAGNOSTICS = 'Aucun point à vérifier'
/** Point to check when the browser said no to keeping the outbox (AD-9). */
export const STORAGE_NOT_KEPT =
  'Le navigateur n’a pas promis de garder les notes en attente : s’il manque de place, il pourrait les effacer avant leur envoi.'
export const RETRY = 'Réessayer'
export const SIGN_IN = 'Se connecter'
