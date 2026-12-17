import type { QueuedNote } from '../ports'

/** The notes of `notes` by session, each session in the order of its first note, each note in its order. */
export function bySession(notes: readonly QueuedNote[]): QueuedNote[][] {
  const groups = new Map<string, QueuedNote[]>()
  for (const note of notes) {
    // A JSON triple: no adventure, folder name or folder ID can make two sessions meet.
    const { adventure, sessionFolder, sessionFolderId } = note.session
    const key = JSON.stringify([adventure, sessionFolder, sessionFolderId ?? null])
    groups.set(key, [...(groups.get(key) ?? []), note])
  }
  return [...groups.values()]
}
