/** Normalized comparison key for a file or folder name: NFC, trimmed, lower case. */
export function nameKey(name: string): string {
  return name.normalize('NFC').trim().toLocaleLowerCase('fr')
}

export function sameName(a: string, b: string): boolean {
  return nameKey(a) === nameKey(b)
}

/**
 * Identity key of a character, place, faction or rule (AD-6): NFC, without
 * accents, lower case, trimmed, inner whitespace collapsed.
 */
export function entityKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .normalize('NFC')
    .toLocaleLowerCase('fr')
    .replace(/\s+/g, ' ')
    .trim()
}
