import type { QueuedNote } from '../ports'
import { offlineState } from './errorState'
import type { NotesSent } from './notes'

/** A write of the outbox without answer after this long is aborted, its requests with it (C5). */
export const NOTE_SEND_TIMEOUT_MS = 20_000

/**
 * `run` with a signal, or every note missing as `offline` once the time ran
 * out: the signal is aborted and `onExpire` called first.
 */
export async function withDeadline(
  run: (signal: AbortSignal) => Promise<NotesSent>,
  notes: readonly QueuedNote[],
  onExpire: () => void,
): Promise<NotesSent> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<NotesSent>((resolve) => {
    timer = setTimeout(() => {
      controller.abort()
      onExpire()
      resolve({ saved: [], missing: notes.map((note) => note.id), error: offlineState('timeout') })
    }, NOTE_SEND_TIMEOUT_MS)
  })
  try {
    return await Promise.race([run(controller.signal), expired])
  } finally {
    clearTimeout(timer)
  }
}
