import { useCallback, useEffect, useMemo, useState } from 'react'
import type { OpenedPreparation, PlayingScene, SessionScenes, TabRole, Tracer } from '../../../app/tracer'

const NONE: PlayingScene = { status: 'none' }

/**
 * Scene being played in the open session (AD-10) and the role of this tab:
 * the leading tab marks it, the others follow what it marks.
 */
export function usePlayingScene(tracer: Tracer, preparation: OpenedPreparation | null | undefined) {
  const [role, setRole] = useState<TabRole>(tracer.role)
  useEffect(() => tracer.lead(setRole), [tracer])

  const session = useMemo<SessionScenes | null>(
    () =>
      preparation
        ? { adventure: preparation.adventure, sessionNumber: preparation.sessionNumber, parts: preparation.content.parts }
        : null,
    [preparation],
  )

  // Bumped when this tab marks a scene or another tab changes it: the state itself lives in `app/`.
  const [version, setVersion] = useState(0)
  const changed = useCallback(() => setVersion((v) => v + 1), [])
  useEffect(() => (session ? tracer.watchPlayingScene(session, changed) : undefined), [tracer, session, changed])

  // Read again on each content (scene found again after a re-read) and on each change; never writes.
  const playing = useMemo(
    () => (session ? tracer.playingScene(session) : NONE),
    // `version` only triggers the read.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [tracer, session, version],
  )

  const play = useCallback(
    (number: number) => {
      if (session && tracer.playScene(session, number)) changed()
    },
    [tracer, session, changed],
  )

  return { role, playing, play }
}
