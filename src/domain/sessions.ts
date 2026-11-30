export interface SessionFolderName {
  /** The integer `NN` of `<NN> - <Title>` (AD-2). */
  number: number
  title: string
}

/** Parses a session folder name such as `02 - Le pont`. Returns null when it has no leading number. */
export function parseSessionFolderName(name: string): SessionFolderName | null {
  const match = /^\s*(\d+)\s*(?:[-–—]\s*(.*))?$/.exec(name.normalize('NFC'))
  if (!match) return null
  return { number: Number.parseInt(match[1], 10), title: (match[2] ?? '').trim() }
}

/**
 * Sorts session folders from the highest `NN` to the lowest, comparing as integers.
 * Folders whose name has no number are dropped.
 */
export function sortSessionsLatestFirst<T extends { name: string }>(
  folders: readonly T[],
): Array<T & SessionFolderName> {
  const parsed: Array<T & SessionFolderName> = []
  for (const folder of folders) {
    const info = parseSessionFolderName(folder.name)
    if (info) parsed.push({ ...folder, ...info })
  }
  return parsed.sort((a, b) => b.number - a.number)
}

/** The folder with the highest integer `NN`, or null. */
export function pickLatestSession<T extends { name: string }>(
  folders: readonly T[],
): (T & SessionFolderName) | null {
  return sortSessionsLatestFirst(folders)[0] ?? null
}
