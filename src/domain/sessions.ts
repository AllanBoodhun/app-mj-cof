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
