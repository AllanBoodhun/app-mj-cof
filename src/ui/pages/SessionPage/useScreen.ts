import { useCallback, useState } from 'react'
import type { SessionApp, TabScreen } from '../../../app/session'

/**
 * Screen of this tab, home or session (story 3.8): kept by the application in the
 * state of the tab, so that a reload shows it again. `launch` opens session `NN`
 * and shows it; `goHome` comes back to the home without touching the session.
 */
export function useScreen(app: SessionApp, chooseSession: (number: number) => Promise<void>) {
  const [screen, setScreen] = useState<TabScreen>(app.screen)

  const launch = useCallback(
    async (number: number) => {
      app.showSession()
      await chooseSession(number)
      setScreen('session')
    },
    [app, chooseSession],
  )

  const goHome = useCallback(() => {
    app.showHome()
    setScreen('home')
  }, [app])

  return { screen, launch, goHome }
}
