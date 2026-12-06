// Texts shared by several screens; only `labels.ts` re-exports them.

/** Between the rank and the title of a scene. */
export const TITLE_SEPARATOR = ' — '
/** Between two statuses on the same line. */
export const STATUS_SEPARATOR = ' · '

/** A session number as the interface shows it (AD-10: the integer `NN`, on two digits). */
export const sessionNumberLabel = (number: number) => String(number).padStart(2, '0')

/** Name of a session, e.g. « Séance 05 · Le pont » (AD-10: the integer `NN`, shown on two digits). */
export const sessionLabel = (number: number, title: string) => {
  const label = `Séance ${sessionNumberLabel(number)}`
  return title ? `${label}${STATUS_SEPARATOR}${title}` : label
}
