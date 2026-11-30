import type { VaultErrorKind } from '../../../app/tracer'

/** French, second-person texts for each failure (EXPERIENCE.md, Voice and Tone). */
export const READ_ERRORS: Record<VaultErrorKind, string> = {
  'not-found':
    "Je ne trouve pas ce dossier. Colle l'adresse d'un dossier Drive (…/folders/…) ou son identifiant, et vérifie que ton compte y a accès.",
  'auth-expired': 'Ta session Google a expiré. Reconnecte-toi pour reprendre la lecture.',
  forbidden:
    "Google refuse l'accès à ce dossier. Reconnecte-toi en acceptant l'accès à Drive ; si Google parle d'application bloquée, note le détail ci-dessous.",
  'rate-limited': 'Google demande une pause : réessaie dans un instant.',
  offline: 'Le grimoire est hors de portée : vérifie ta connexion, puis réessaie.',
}

export const SIGN_IN_ERRORS: Record<VaultErrorKind, string> = {
  'not-found': READ_ERRORS['not-found'],
  'auth-expired':
    "La connexion Google n'a pas abouti (fenêtre fermée ou bloquée). Réessaie, et autorise les fenêtres surgissantes pour ce site si besoin.",
  forbidden:
    "Google a refusé la connexion. Si Google parle d'application bloquée ou non vérifiée, note le détail ci-dessous.",
  'rate-limited': READ_ERRORS['rate-limited'],
  offline: 'Impossible de joindre Google : vérifie ta connexion, puis réessaie.',
}

export const NO_PREPARATION = 'Aucune préparation trouvée dans ce dossier… pour l’instant.'
export const LOADING = 'On feuillette le grimoire…'

/** Failures after which only a new sign-in can help. */
export const NEEDS_SIGN_IN: ReadonlySet<VaultErrorKind> = new Set(['auth-expired', 'forbidden'])
