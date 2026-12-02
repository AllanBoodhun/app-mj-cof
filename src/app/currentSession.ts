import { proposedSession, type VaultModel, type VaultSession } from '../domain/vault'
import type { LocalState } from '../ports'

/** `LocalState` key of the current session of an adventure (AD-10), holding its integer `NN`. */
export const currentSessionKey = (adventure: string) => `current-session:${adventure}`

/** The integer `NN` of a stored value, or null when there is none or it is not one. */
function storedNumber(value: string | null): number | null {
  return value !== null && /^\d+$/.test(value) ? Number.parseInt(value, 10) : null
}

export interface CurrentSessionDeps {
  state: LocalState
  /** Whether this tab leads the session (AD-10): only the leading tab writes the session it fixes. */
  leads: () => boolean
}

/** The session to open, and the kept one it replaces when that one left the vault. */
export interface PickedSession {
  session?: VaultSession
  missing: number | null
}

/**
 * Current session of this tab (AD-10). Until it is fixed, it follows the kept
 * session, else the proposed one; it is fixed by Allan's choice or once the
 * screen is built from Drive, and from then on a refresh never changes it.
 * The leading tab keeps the fixed session in `LocalState`; a read-only tab never writes it.
 */
export function createCurrentSession({ state, leads }: CurrentSessionDeps) {
  let current: { adventure: string; number: number } | null = null
  let fixed = false
  /** Kept session that left the vault, shown until Allan chooses a session. */
  let missing: number | null = null
  /** Adventure of the last snapshot built, which a choice of session applies to. */
  let shownAdventure: string | null = null

  return {
    /** Notes the adventure of the snapshot being built: a choice of session applies to it. */
    show(adventure: string | null): void {
      shownAdventure = adventure
    },

    /** The session to open in the model, and the kept one it replaces when that one left the vault. */
    pick(model: VaultModel, adventure: string): PickedSession {
      const prepared = model.sessions.filter((session) => session.hasPreparation)
      const proposed = proposedSession(model)
      const pinned = fixed && current?.adventure === adventure ? current.number : null
      const wanted = pinned ?? storedNumber(state.get(currentSessionKey(adventure)))
      if (wanted === null) return { session: proposed, missing: null }
      const found = prepared.find((session) => session.number === wanted)
      const kept = pinned === null ? null : missing
      if (found) return { session: found, missing: kept }
      if (!proposed) return { session: undefined, missing: kept }
      return { session: proposed, missing: wanted }
    },

    /** Fixes the picked session; the leading tab keeps it on the device. */
    fix(adventure: string, session: VaultSession, keptMissing: number | null): void {
      current = { adventure, number: session.number }
      fixed = true
      missing = keptMissing
      const key = currentSessionKey(adventure)
      if (leads() && state.get(key) !== String(session.number)) state.set(key, String(session.number))
    },

    /** Fixes session `number` of the shown adventure (Allan's choice); false when no adventure is shown. */
    choose(number: number): boolean {
      const adventure = shownAdventure
      if (!adventure) return false
      current = { adventure, number }
      fixed = true
      missing = null
      return true
    },
  }
}

export type CurrentSession = ReturnType<typeof createCurrentSession>
