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

export const ADVENTURE_FILE = 'Aventure.md'
/** `##` sections of `Aventure.md` the adventure home recalls (R16, AD-5). */
export const LAST_EVENT_SECTION = 'Dernier événement'
export const OPEN_THREADS_SECTION = 'Fils en suspens'
export const REPORT_FILE = 'Compte-rendu.md'
/** Rules shared by every adventure (AD-2). */
export const GRIMOIRE_DIR = 'Grimoire'
/** Only Markdown files of the scope are ever read (AD-2: `Sources/` and PDF never). */
export const MARKDOWN_EXTENSION = '.md'

/** Character, place and faction sheets of an adventure (AD-2). */
export const CHARACTERS_DIR = 'Personnages'
export const PLACES_DIR = 'Lieux'
export const FACTIONS_DIR = 'Factions'
export const JOURNAL_FILE = 'Journal.md'
/** Value of the `type` property of a session journal (AD-5). */
export const JOURNAL_TYPE = 'journal'
/** Scene title of a note taken while no scene is being played (AD-9). */
export const OFF_SCENE_TITLE = '(hors scène)'
/** Tag that marks a house rule at the end of a journal line, before its ID (AD-9). */
export const HOUSE_RULE_TAG = '#regle-maison'

/** Files of a session or adventure: a link to one of them is never an entity (AD-6). */
export const SESSION_FILES = [PREPARATION_FILE, REPORT_FILE, JOURNAL_FILE, ADVENTURE_FILE] as const

/** Properties of a sheet shown under its summary, in this order. */
export const SHEET_META_KEYS = ['statut', 'faction', 'lieu'] as const
export type SheetMetaKey = (typeof SHEET_META_KEYS)[number]

/** `role` of a player character sheet (AD-5); any other value is a non-player character. */
export const PC_ROLE = 'pj'

/** Extensions of attachments (documents, images, audio, video): a link to one is never an entity (AD-6). */
export const ATTACHMENT_EXTENSIONS = [
  'pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif', 'heic', 'tif', 'tiff',
  'mp3', 'wav', 'ogg', 'm4a', 'flac', 'mp4', 'webm', 'mov', 'mkv', 'avi', 'ogv',
  'canvas', 'base', 'zip', 'txt', 'csv', 'doc', 'docx', 'xls', 'xlsx', 'odt', 'epub',
] as const

/** `type` of a rule sheet of `Grimoire/` (AD-5); its keywords and its source are these properties. */
export const RULE_TYPE = 'regle'
export const RULE_KEYWORDS_KEY = 'mots_cles'
export const RULE_SOURCE_KEY = 'source'
