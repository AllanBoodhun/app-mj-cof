// Every text the interface shows, accessible names included (EXPERIENCE.md, Voice and Tone).
import type { VaultErrorKind } from '../app/session'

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

/** Label of each property shown under the summary of a sheet. */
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

/** Bottom line of the outline after a successful refresh from Drive, e.g. « Actualisé à 21:07 ». */
export const refreshedAtLabel = (date: Date) =>
  `Actualisé à ${date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
/** Bottom line of the outline once the Google token expired: refreshing waits for a new sign-in. */
export const REFRESH_PAUSED_LABEL = 'Actualisation en pause'
/** Button next to « Actualisation en pause », and action of every failure that needs a new sign-in. */
export const RECONNECT_LABEL = 'Se reconnecter'

/** Name of a session, e.g. « Séance 05 · Le pont » (AD-10: the integer `NN`, shown on two digits). */
export const sessionLabel = (number: number, title: string) => {
  const label = `Séance ${String(number).padStart(2, '0')}`
  return title ? `${label}${STATUS_SEPARATOR}${title}` : label
}
/** Accessible name of the list of sessions of the picker. */
export const SESSION_PICKER_LABEL = 'Choisir la séance à ouvrir'
/** Mark of the session the application proposes in the picker (AD-10). */
export const PROPOSED_SESSION_TAG = 'proposée'
/** Mark of a session that has a `Compte-rendu.md` in the picker. */
export const PLAYED_SESSION_TAG = 'jouée'
/** Shown under the session heading when the kept session left the vault (AD-10). */
export const missingSessionLabel = (number: number) =>
  `Séance ${String(number).padStart(2, '0')} introuvable : séance proposée ouverte`

/** Title of the application, above every screen. */
export const APP_TITLE = 'Journal de quête'
/** Line under the session heading: the adventure and the file read, e.g. « Port Ulysse · Préparation.md ». */
export const preparationMetaLabel = (adventure: string) => `${adventure}${STATUS_SEPARATOR}Préparation.md`
/** Shown in the outline when the preparation has neither `#` nor `##` heading. */
export const EMPTY_OUTLINE_LABEL = "Cette préparation n'a encore ni partie (#) ni scène (##)."
/** Accessible name of the session panel. */
export const SESSION_PANEL_LABEL = 'Panneau de séance'
/** Accessible names of the box of a task item, done or not. */
export const TASK_DONE_LABEL = 'fait'
export const TASK_TODO_LABEL = 'à faire'
/** Badge text of each typed callout (DESIGN.md, Components: Bloc typé). */
export const CALLOUT_BADGE_LABELS = {
  lire: 'À LIRE',
  pnj: 'PNJ',
  secret: 'SECRET MJ',
  stats: 'STATS',
  'hors-source': 'HORS SOURCE',
  rencontres: 'RENCONTRES',
  regle: 'RÈGLE',
} as const
/** Before the technical detail of a message (e.g. Google's raw error). */
export const DETAIL_PREFIX = 'Détail : '
/** One diagnostic of the vault, with the path it is about. */
export const diagnosticLabel = (path: string, message: string) => `${path} : ${message}`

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
} as const
/** Button of the status line that opens « État du grimoire ». */
export const DETAILS_LABEL = 'Détails'
/** Title of the view of the state of the vault, in the panel or in the reading column. */
export const VAULT_STATUS_TITLE = 'État du grimoire'
/** « État du grimoire » when the vault has nothing to check. */
export const NO_DIAGNOSTICS = 'Aucun point à vérifier'
export const RETRY = 'Réessayer'
export const SIGN_IN = 'Se connecter'

// Search (Ctrl+K).

/** Accessible name of the search bar and of its field. */
export const SEARCH_LABEL = 'Chercher dans le grimoire'
export const SEARCH_PLACEHOLDER = 'Un nom : PJ, PNJ, lieu, faction…'
/** Shown when no name matches the search; the text typed stays (decided by Allan, 2026-12-03). */
export const NO_SEARCH_RESULT = 'Aucune trace de ce nom dans le grimoire.'
/** Accessible name of the list of results. */
export const SEARCH_RESULTS_LABEL = 'Résultats de la recherche'
/** Origin of a name that has a sheet. */
export const SHEET_ORIGIN_LABEL = 'Fiche'
/** File of a session where a name is cited, after the session name. */
export const SESSION_FILE_LABELS = {
  report: 'compte-rendu',
  preparation: 'préparation',
} as const
/** Origin of a name cited by a session, e.g. « Séance 02 · La crypte — compte-rendu ». */
export const sessionOriginLabel = (number: number, title: string, file: keyof typeof SESSION_FILE_LABELS) =>
  `${sessionLabel(number, title)}${TITLE_SEPARATOR}${SESSION_FILE_LABELS[file]}`
/** Other sessions that cite the same name, e.g. « +2 séances ». */
export const otherSessionsLabel = (count: number) => (count === 1 ? '+1 séance' : `+${count} séances`)
/** Heading of the origin of a name on its card. */
export const APPEARS_IN_LABEL = 'Apparaît dans'

// Places (story 2.6).

/** Heading of the PNJ linked to a place, on its card. */
export const LINKED_NPCS_LABEL = 'PNJ liés'
/** Heading of the sessions where the group went to a place, on its card. */
export const PLACE_SESSIONS_LABEL = 'Séances'
/** Names the result line of a place or a session shows of a list before « +N ». */
const SUMMARY_NAMES = 3
/** The first names of a list, then « +N » for the others, e.g. « Zéphine, Ongmar, Lise +2 »; empty for no name. */
const namesSummary = (names: readonly string[]) => {
  const extra = names.length - SUMMARY_NAMES
  return names.length === 0 ? '' : `${names.slice(0, SUMMARY_NAMES).join(', ')}${extra > 0 ? ` +${extra}` : ''}`
}
/**
 * Result line of a place, e.g. « Zéphine Cordelâche, Henri-Thierry, Ongmar +2 · Séances 05, 03 »
 * (AD-10: `NN` on two digits); only the parts that are not empty, an empty text when both are.
 */
export const placeSummaryLabel = (npcs: readonly string[], sessions: readonly number[]) => {
  const names = namesSummary(npcs)
  const numbers = sessions.length === 0 ? '' : `${PLACE_SESSIONS_LABEL} ${sessions.map((n) => String(n).padStart(2, '0')).join(', ')}`
  return [names, numbers].filter(Boolean).join(STATUS_SEPARATOR)
}

// Sessions (story 2.7).

/** Heading of the group of the sessions a search « séance N » finds, after « Aussi cités ». */
export const SESSION_GROUP_LABEL = 'Séances'
/**
 * Result line of a session, under its name: its PNJ, places and names cited, in the order given,
 * e.g. « Grimm Forgeval, Mère Ortie · Combe-Grise · Rat géant, Val-Morne, Plan +1 »; the empty lists left out.
 */
export const sessionSummaryLabel = (lists: readonly (readonly string[])[]) => lists.map(namesSummary).filter(Boolean).join(STATUS_SEPARATOR)

// Rules of the grimoire (story 2.9).

/** Heading of the group of the rules: first when a rule is the very text typed, else after « Séances ». */
export const RULE_GROUP_LABEL = 'Règles'
/** Source of a rule whose `source` is `maison`. */
export const HOUSE_RULE_LABEL = 'Règle maison'
/** Source of a rule whose sheet gives none. */
export const NO_RULE_SOURCE_LABEL = 'Source non indiquée'
/** Line under the title of a rule, in its result and on its card: « COF p. 220-222 », « Règle maison » or « Source non indiquée ». */
export const ruleSourceLabel = (source: string | undefined) => {
  if (!source?.trim()) return NO_RULE_SOURCE_LABEL
  return source.trim().toLocaleLowerCase('fr') === 'maison' ? HOUSE_RULE_LABEL : source.trim()
}
