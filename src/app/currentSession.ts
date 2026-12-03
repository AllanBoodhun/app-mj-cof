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
  /** Background refreshes in a row that did not find the fixed session; 0 once it is found again. */
  let absences = 0

  /** `NN` of the session fixed for `adventure`, or null when none is fixed for it. */
  const fixedNumber = (adventure: string): number | null =>
    fixed && current?.adventure === adventure ? current.number : null

  /** Writes the current session in `LocalState`, from the leading tab only. */
  const keepOnDevice = () => {
    if (!current || !leads()) return
    const key = currentSessionKey(current.adventure)
    if (state.get(key) !== String(current.number)) state.set(key, String(current.number))
  }

  return {
    /** Notes the adventure of the snapshot being built: a choice of session applies to it. */
    show(adventure: string | null): void {
      shownAdventure = adventure
    },

    /** The session to open in the model, and the kept one it replaces when that one left the vault. */
    pick(model: VaultModel, adventure: string): PickedSession {
      const prepared = model.sessions.filter((session) => session.hasPreparation)
      const proposed = proposedSession(model)
      const pinned = fixedNumber(adventure)
      const wanted = pinned ?? storedNumber(state.get(currentSessionKey(adventure)))
      if (wanted === null) return { session: proposed, missing: null }
      const found = prepared.find((session) => session.number === wanted)
      const kept = pinned === null ? null : missing
      if (found) return { session: found, missing: kept }
      if (!proposed) return { session: undefined, missing: kept }
      return { session: proposed, missing: wanted }
    },

    fixedNumber,

    /** Notes that a background refresh did not find the fixed session; true when it is the first in a row. */
    absent(): boolean {
      absences += 1
      return absences === 1
    },

    /** Notes that the fixed session was found again: the next absence is a first one. */
    present(): void {
      absences = 0
    },

    /** Fixes the picked session; the leading tab keeps it on the device. */
    fix(adventure: string, session: VaultSession, keptMissing: number | null): void {
      current = { adventure, number: session.number }
      fixed = true
      missing = keptMissing
      // Fixed (found by a refresh or a sync, or replacing one that left): its next absence is a first one.
      absences = 0
      keepOnDevice()
    },

    /**
     * Keeps the fixed session on the device, as `fix` does: called when this tab
     * starts to lead (a read-only tab promoted). Nothing when no session is fixed.
     */
    keep(): void {
      if (fixed) keepOnDevice()
    },

    /** Fixes session `number` of the shown adventure (Allan's choice); false when no adventure is shown. */
    choose(number: number): boolean {
      const adventure = shownAdventure
      if (!adventure) return false
      current = { adventure, number }
      fixed = true
      missing = null
      absences = 0
      return true
    },
  }
}

export type CurrentSession = ReturnType<typeof createCurrentSession>
