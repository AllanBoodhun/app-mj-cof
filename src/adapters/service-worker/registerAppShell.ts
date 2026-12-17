import { registerSW } from 'virtual:pwa-register'

type Register = typeof registerSW

const noop = () => undefined

/**
 * Registers the service worker that caches the application shell (AD-8). A rendered tab never
 * reloads: no prompt for a new version, and `onNeedReload` replaces the library's default
 * `window.location.reload()` when another tab hands the control to that version.
 */
export function registerAppShell(register: Register = registerSW): void {
  register({ immediate: true, onNeedRefresh: noop, onNeedReload: noop })
}
