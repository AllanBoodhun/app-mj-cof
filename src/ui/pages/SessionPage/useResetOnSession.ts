import { useLayoutEffect, useRef } from 'react'

/**
 * Another session on screen (another adventure or `NN`: Allan's choice, or the kept one left the vault): `reset` runs,
 * so the open card closes. The reading starts at its top: `useReadingScene` drops the anchor of the previous session.
 */
export function useResetOnSession(session: unknown, reset: () => void): void {
  const shown = useRef(session)
  useLayoutEffect(() => {
    if (shown.current === session) return
    shown.current = session
    reset()
  }, [session, reset])
}
