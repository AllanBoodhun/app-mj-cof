import type { OpenedPreparation } from '../../../app/session'

/**
 * Identity of the session shown: its adventure and its `NN`, or null without a
 * preparation. Another identity closes the open card and starts the reading at
 * its top; a re-read of the same session does neither.
 */
export function sessionIdentity(preparation: OpenedPreparation | null | undefined): string | null {
  return preparation ? `${preparation.adventure}\u0000${preparation.sessionNumber}` : null
}
