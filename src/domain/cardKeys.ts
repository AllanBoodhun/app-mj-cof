// The one rule of the synthetic card keys: a card that is not an entity (a session, a rule,
// « État du grimoire ») has a key that starts with a NUL, which no file name nor link gives.

/** Synthetic key of a card in `namespace` (or the start of the keys of that namespace): never the key of an entity card. */
export const syntheticKey = (namespace: string): string => `\u0000${namespace}`
