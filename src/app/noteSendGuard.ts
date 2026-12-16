import { NOTE_SEND_ABANDONED, type LocalState } from '../ports'

/**
 * After a write aborted by its deadline, the notes read back stay on the device this long (C5):
 * the aborted write may reach Drive late and erase them; each pass meanwhile adds them again.
 */
export const NOTE_SEND_GUARD_MS = 2 * 60_000

/**
 * When a write of the outbox was last aborted, one key for the whole outbox: notes of the same
 * journal may sit in two groups (with and without folder ID), and a late write erases both.
 * Kept in `LocalState`, so that the guard survives a reload. A device that cannot keep it guards nothing.
 */
export function createSendGuard(state: LocalState) {
  return {
    /** Notes that a write was aborted now. */
    abandoned() {
      try {
        state.set(NOTE_SEND_ABANDONED, String(Date.now()))
      } catch {
        // Nothing kept: the notes read back leave the device as before the guard.
      }
    },

    /** Whether a write was aborted less than `NOTE_SEND_GUARD_MS` ago. */
    guarded(): boolean {
      try {
        const at = Number(state.get(NOTE_SEND_ABANDONED))
        return Number.isFinite(at) && at > 0 && Date.now() - at < NOTE_SEND_GUARD_MS
      } catch {
        return false
      }
    },
  }
}
