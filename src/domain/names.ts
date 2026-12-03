// Three name keys, one per use. Two names are the same when their keys are equal.
// - `nameKey`: a file or folder name of the vault (`Séances`, `Aventure.md`).
//   NFC, trimmed, lower case; accents kept.
// - `entityKey`: a character, place, faction or rule (AD-6). Also ignores
//   accents and collapses inner whitespace, so `Zéphine` and ` ZEPHINE ` match.
// - `sceneTitleKey`: the title of a scene (Consistency Conventions). NFC and
//   trimmed only: case and accents count, so `Le pont` and `le pont` differ.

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

/** Comparison key for a scene title: NFC, trimmed; case and accents kept. */
export function sceneTitleKey(title: string): string {
  return title.normalize('NFC').trim()
}

export function sameSceneTitle(a: string, b: string): boolean {
  return sceneTitleKey(a) === sceneTitleKey(b)
}
