import { createContext, useContext } from 'react'

/** How a `[[…]]` link of the reading or of a sheet opens a card of the session panel (lot 9). */
export interface EntityLinks {
  /** Key of the card the target opens, or null when the link names none: it then stays plain text. */
  resolve: (target: string) => string | null
  /** Opens the card; `opener` gets the focus back when the card closes. */
  open: (key: string, opener: HTMLElement) => void
}

/** Given by the page, so that the click crosses `BlockList`, callouts and `InlineContent` without a prop at each level. */
export const EntityLinksContext = createContext<EntityLinks | null>(null)

/** The links of the screen, or null outside a session: every `[[…]]` is then plain text. */
export function useEntityLinks(): EntityLinks | null {
  return useContext(EntityLinksContext)
}
