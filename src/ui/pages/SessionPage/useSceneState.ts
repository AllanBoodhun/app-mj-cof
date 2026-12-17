import { useCallback, useMemo, type RefObject } from 'react'
import { sceneAt, sceneStatus, type SceneRef } from '../../../app/scenes'
import { leadsTab, type OpenedPreparation, type SessionApp } from '../../../app/session'
import type { BannerScene } from '../../molecules/ReadingBanner'
import { bannerRules } from './sceneRules'
import { usePlayingScene } from './usePlayingScene'
import { useReadingScene } from './useReadingScene'

const bannerScene = ({ number, key, partTitle }: SceneRef): BannerScene => ({ number, title: key.title, partTitle })

/**
 * Scene read and scene played, as the outline, the reading banner and the
 * « tu lis ailleurs » reminder show them (AD-10): one state for all three.
 */
export function useSceneState(
  app: SessionApp,
  preparation: OpenedPreparation | null | undefined,
  readingRef: RefObject<HTMLElement | null>,
  /** Identity of the session shown (`sessionIdentity`): another one starts the reading at its top. */
  session: string | null,
  /** False while the reading is not on screen (the adventure home): it is measured again once back. */
  shown = true,
) {
  const parts = preparation?.content.parts
  const readingNumber = useReadingScene(readingRef, shown ? parts : undefined, session)
  const { role, playing, play } = usePlayingScene(app, preparation)

  const reading = useMemo(
    () => (parts && readingNumber !== null ? sceneAt(parts, readingNumber) : null),
    [parts, readingNumber],
  )
  const playingScene = playing.status === 'playing' ? playing.scene : null
  const playingNumber = playingScene?.number ?? null
  /** The scene played comes from the last note, not from Allan (AD-10). */
  const deduced = playing.status === 'playing' && playing.deduced === true

  const statusOf = useCallback(
    (number: number) => ({ ...sceneStatus(number, playingNumber, readingNumber), deduced: deduced && number === playingNumber }),
    [playingNumber, readingNumber, deduced],
  )

  return {
    statusOf,
    /** Rank of the scene played, 0 for none (progress bar). */
    playingRank: playingNumber ?? 0,
    reading: reading && bannerScene(reading),
    readingNumber,
    playing: playingScene && { ...bannerScene(playingScene), deduced },
    /** The scene played itself, as a note freezes it. */
    playingScene,
    /** Role of this tab (AD-10): only the leader notes. */
    role,
    readOnly: role === 'follower',
    /** « Jouer » is disabled until this tab leads. */
    playDisabled: !leadsTab(role),
    ...bannerRules(readingNumber, playingNumber, deduced),
    playReading: () => {
      if (reading) play(reading.number)
    },
  }
}

export type SceneState = ReturnType<typeof useSceneState>
