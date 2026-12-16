import { TAB_SCREEN_KEY, type LocalState } from '../ports'

/** Screen a tab shows: the adventure home or the session screen (story 3.8, AD-10). */
export type TabScreen = 'home' | 'session'

const SESSION: TabScreen = 'session'
const HOME: TabScreen = 'home'

/**
 * Screen of this tab, kept in its own state (`tab`): a reload shows it again,
 * a new tab opens on the home. Without `tab`, always the session screen.
 */
export function createTabScreen(tab?: LocalState) {
  return {
    screen: (): TabScreen => (!tab || tab.get(TAB_SCREEN_KEY) === SESSION ? SESSION : HOME),
    showHome: (): void => tab?.set(TAB_SCREEN_KEY, HOME),
    showSession: (): void => tab?.set(TAB_SCREEN_KEY, SESSION),
  }
}
