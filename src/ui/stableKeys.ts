/**
 * React keys from content identities, numbered by occurrence: `a#0`, `b#0`, `a#1`.
 * Unlike array indexes, a key follows its content when a refresh inserts or removes
 * something before it, and a changed identity remounts the component (fresh state).
 */
export function stableKeys(identities: readonly string[]): string[] {
  const seen = new Map<string, number>()
  return identities.map((identity) => {
    const count = seen.get(identity) ?? 0
    seen.set(identity, count + 1)
    return `${identity}#${count}`
  })
}
