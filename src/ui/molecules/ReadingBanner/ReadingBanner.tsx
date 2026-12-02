import { Button } from '../../atoms/Button'
import {
  BEFORE_FIRST_SCENE_LABEL,
  NO_PLAYING_SCENE_LABEL,
  PATH_SEPARATOR,
  PLAY_SCENE_LABEL,
  READ_ONLY_LABEL,
  sceneLabel,
  STATUS_SEPARATOR,
  TITLE_SEPARATOR,
  UNTITLED_PART_LABEL,
  UNTITLED_SCENE_LABEL,
} from '../../labels'
import styles from './ReadingBanner.module.scss'

/** A scene as the banners name it. */
export interface BannerScene {
  /** 1-based rank of the scene in the session. */
  number: number
  title: string
  partTitle: string
}

export interface ReadingBannerProps {
  /** The scene being read, or null before the first scene. */
  reading: BannerScene | null
  /** True when no scene is being played: says so, visibly (AD-10). */
  noPlaying: boolean
  /** True when another tab leads the session: « Jouer » is disabled. */
  readOnly: boolean
  /** Marks the scene read as being played. */
  onPlay: () => void
  /** False hides « Jouer » (scene read already played, or none read); its room stays. */
  canPlay: boolean
  /** Disables « Jouer » without a message, e.g. while the tab lock has not answered yet. */
  playDisabled?: boolean
}

/**
 * Fixed banner above the reading: part › scene read, statuses and « ▶ Jouer
 * cette scène ». One line whatever the state, so the reading never moves.
 */
export function ReadingBanner({ reading, noPlaying, readOnly, onPlay, canPlay, playDisabled = false }: ReadingBannerProps) {
  const statuses = [noPlaying && NO_PLAYING_SCENE_LABEL, readOnly && READ_ONLY_LABEL].filter(Boolean).join(STATUS_SEPARATOR)
  return (
    <div className={styles.banner}>
      <p className={styles.path}>
        {reading ? (
          <>
            {reading.partTitle || UNTITLED_PART_LABEL}
            {PATH_SEPARATOR}
            <b className={styles.scene}>
              {sceneLabel(reading.number)}
              {TITLE_SEPARATOR}
              {reading.title || UNTITLED_SCENE_LABEL}
            </b>
          </>
        ) : (
          BEFORE_FIRST_SCENE_LABEL
        )}
        {statuses && (
          <span className={styles.status} role="status">
            {STATUS_SEPARATOR}
            {statuses}
          </span>
        )}
      </p>
      <Button
        variant="secondary"
        className={canPlay ? undefined : styles.hidden}
        onClick={onPlay}
        disabled={!canPlay || readOnly || playDisabled}
        aria-hidden={canPlay ? undefined : true}
        tabIndex={canPlay ? undefined : -1}
      >
        {PLAY_SCENE_LABEL}
      </Button>
    </div>
  )
}
