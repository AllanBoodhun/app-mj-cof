import { useCallback, useEffect, useMemo, useState } from 'react'
import type { OpenedPreparation, PlayingScene, SessionScenes, TabRole, SessionApp } from '../../../app/session'

const NONE: PlayingScene = { status: 'none' }

/**
 * Scene being played in the open session (AD-10) and the role of this tab:
 * the leading tab marks it, the others follow what it marks.
 */
export function usePlayingScene(app: SessionApp, preparation: OpenedPreparation | null | undefined) {
  const [role, setRole] = useState<TabRole>(app.role)
  useEffect(() => app.lead(setRole), [app])

  const session = useMemo<SessionScenes | null>(
    () =>
      preparation
        ? {
            adventure: preparation.adventure,
            sessionNumber: preparation.sessionNumber,
            parts: preparation.content.parts,
            // A new journal (note written, refresh) deduces the scene again.
            journal: preparation.journal,
          }
        : null,
    [preparation],
  )

  // Bumped when this tab marks a scene or another tab changes it: the state itself lives in `app/`.
  const [version, setVersion] = useState(0)
  const changed = useCallback(() => setVersion((v) => v + 1), [])
  useEffect(() => (session ? app.watchPlayingScene(session, changed) : undefined), [app, session, changed])

  // Read again on each content (scene found again after a re-read) and on each change; never writes.
  const playing = useMemo(
    () => (session ? app.playingScene(session) : NONE),
    // `version` only triggers the read.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [app, session, version],
  )

  const play = useCallback(
    (number: number) => {
      if (session && app.playScene(session, number)) changed()
    },
    [app, session, changed],
  )

  return { role, playing, play }
}
