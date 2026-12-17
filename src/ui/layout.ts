/**
 * Width under which the session screen shows the reading alone, the outline and the panel in drawers
 * (AD-16, EXPERIENCE.md: Responsive & Platform). The only width query of the application: Sass reads it
 * through `one-column-query()` (`vite.config.ts`), the code through `useMediaQuery`.
 */
export const ONE_COLUMN_QUERY = '(width < 1000px)'

/**
 * The only criterion of device (AD-16): the main pointer is coarse, a finger. A tablet with a stylus stays a
 * tablet; a laptop with a touch screen is not one. Read by `useCoarsePointer`, never by the CSS.
 */
export const COARSE_POINTER_QUERY = '(pointer: coarse)'
