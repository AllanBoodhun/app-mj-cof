/** Normalized comparison key for a file or folder name: NFC, trimmed, lower case. */
export function nameKey(name: string): string {
  return name.normalize('NFC').trim().toLocaleLowerCase('fr')
}

export function sameName(a: string, b: string): boolean {
  return nameKey(a) === nameKey(b)
}
