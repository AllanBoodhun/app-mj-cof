import { isVaultError, type FileCache, type LocalState, type NoteOutbox, type QueuedNote, type VaultReader, type VaultWriter } from '../ports'
import { createSendGuard } from './noteSendGuard'
import { addNotes, type NotesSent, type SentNote } from './notes'

export { NOTE_SEND_GUARD_MS } from './noteSendGuard'

/** A write of the outbox without answer after this long is aborted, its requests with it (C5). */
export const NOTE_SEND_TIMEOUT_MS = 20_000

export interface NoteSenderDeps {
  outbox: NoteOutbox
  vault: VaultReader
  writer?: VaultWriter
  /** Gives the root the shown files come from. */
  cache: FileCache
  /** Keeps, across a reload, when a write was last aborted. */
  state: LocalState
  /** True when this tab may write now (leads, has a writer, is online); else why the notes wait. */
  canSend: () => true | 'offline' | 'forbidden'
  /** Hears the end of each pass, whatever it did: the outbox may have changed. */
  onPass?: () => void
  /** Hears the notes read back in their journal, those the 2 min guard keeps on the device included. */
  onSaved?: (ids: readonly string[]) => void
}

type SendDeps = { writer: VaultWriter; rootId: string }

/** The notes of `notes` by session, each session in the order of its first note, each note in its order. */
function bySession(notes: readonly QueuedNote[]): QueuedNote[][] {
  const groups = new Map<string, QueuedNote[]>()
  for (const note of notes) {
    // A JSON triple: no adventure, folder name or folder ID can make two sessions meet.
    const { adventure, sessionFolder, sessionFolderId } = note.session
    const key = JSON.stringify([adventure, sessionFolder, sessionFolderId ?? null])
    groups.set(key, [...(groups.get(key) ?? []), note])
  }
  return [...groups.values()]
}

/**
 * The one sender of the outbox (AD-9), in the tab that leads (AD-10): it
 * writes each session's waiting notes in one write, then forgets only the
 * notes read back in the journal. One pass at a time: two writes never cross.
 * Each write is aborted after `NOTE_SEND_TIMEOUT_MS`, so that a silent Drive
 * never holds the notes behind it. After an aborted write, the notes read
 * back stay queued for `NOTE_SEND_GUARD_MS`, each pass adding them again if
 * the aborted write, landing late, erased them (C5).
 */
export function createNoteSender({ outbox, vault, writer, cache, state, canSend, onPass, onSaved }: NoteSenderDeps) {
  const guard = createSendGuard(state)
  const waiting = new Map<string, Array<(result: SentNote) => void>>()
  let running: Promise<void> | null = null
  let again = false

  function publish(ids: readonly string[], result: SentNote) {
    for (const id of ids) {
      for (const resolve of waiting.get(id) ?? []) resolve(result)
      waiting.delete(id)
    }
  }

  /** `addNotes`, or every note missing as `offline` once its time ran out, its requests aborted. */
  async function withDeadline(deps: SendDeps, notes: QueuedNote[]): Promise<NotesSent> {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const expired = new Promise<NotesSent>((resolve) => {
      timer = setTimeout(() => {
        controller.abort()
        guard.abandoned()
        resolve({ saved: [], missing: notes.map((note) => note.id), error: { kind: 'offline', detail: 'timeout' } })
      }, NOTE_SEND_TIMEOUT_MS)
    })
    try {
      return await Promise.race([addNotes({ vault, ...deps }, notes, controller.signal), expired])
    } finally {
      clearTimeout(timer)
    }
  }

  async function sendSession(deps: SendDeps, notes: QueuedNote[]) {
    const allowed = canSend()
    if (allowed !== true) return publish(notes.map((note) => note.id), { status: 'pending', kind: allowed })
    const heldBefore = guard.guarded()
    const sent = await withDeadline(deps, notes)
    // Not forgotten if the outbox fails here: the next pass finds them in the journal and forgets them then.
    // Nor if the guard was on when the write started or is on now: a write aborted may still land and
    // erase them; a pass that starts after the guard adds them again if need be, then forgets them.
    if (sent.saved.length > 0 && !heldBefore && !guard.guarded()) await outbox.remove(sent.saved).catch(() => undefined)
    if (sent.saved.length > 0) onSaved?.(sent.saved)
    publish(sent.saved, { status: 'saved' })
    publish(sent.missing, { status: 'pending', kind: sent.error?.kind ?? 'not-found' })
  }

  async function pass() {
    let notes: QueuedNote[] = []
    try {
      notes = await outbox.list()
      if (notes.length === 0) return
      const allowed = canSend()
      if (allowed !== true || !writer) {
        return publish(notes.map((note) => note.id), { status: 'pending', kind: allowed === true ? 'forbidden' : allowed })
      }
      // The root the shown files come from (not the chosen one, which may differ after a failed sync).
      const rootId = await cache.getRootId()
      for (const group of bySession(notes)) {
        // Without a root, only the notes that carry their folder ID can find their session.
        if (rootId || group[0].session.sessionFolderId) await sendSession({ writer, rootId: rootId ?? '' }, group)
        else publish(group.map((note) => note.id), { status: 'pending', kind: 'not-found' })
      }
    } catch (error) {
      // The outbox or the cache failed: every note heard of waits for the next pass.
      const ids = notes.length > 0 ? notes.map((note) => note.id) : [...waiting.keys()]
      // Not a network failure: only a vault error keeps its own kind.
      publish(ids, { status: 'pending', kind: isVaultError(error) ? error.kind : 'storage' })
    }
  }

  return {
    /**
     * Sends the waiting notes. Called during a pass, runs one more pass after
     * it (the note just added may have been listed too late). Never rejects.
     */
    send(): Promise<void> {
      if (running) {
        again = true
        return running
      }
      running = (async () => {
        try {
          do {
            again = false
            await pass()
            onPass?.()
          } while (again)
        } finally {
          running = null
        }
      })()
      return running
    },

    /** The result of the first pass that handles the note `id`. */
    result(id: string): Promise<SentNote> {
      return new Promise((resolve) => waiting.set(id, [...(waiting.get(id) ?? []), resolve]))
    },
  }
}

export type NoteSender = ReturnType<typeof createNoteSender>
