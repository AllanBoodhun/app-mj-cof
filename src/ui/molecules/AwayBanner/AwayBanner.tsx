import { Button } from '../../atoms/Button'
import {
  AWAY_PLAYING_DEDUCED_LABEL,
  AWAY_PLAYING_LABEL,
  AWAY_READING_LABEL,
  AWAY_SCENE_ARTICLE,
  READING_PREAMBLE_LABEL,
  RETURN_LABEL,
  sceneLabel,
  TITLE_SEPARATOR,
  UNTITLED_SCENE_LABEL,
} from '../../labels'
import styles from './AwayBanner.module.scss'

export interface AwayBannerProps {
  /** Rank of the scene being read, or null before the first scene. */
  readingNumber: number | null
  /** The scene being played, `deduced` from the last note (AD-10); null keeps the slot empty. */
  playing: { number: number; title: string; deduced?: boolean } | null
  /** False keeps the slot, empty and invisible: the reading below never moves. */
  away: boolean
  /** Scrolls the reading, and only it, back to the scene being played. */
  onReturn: () => void
}

/** « Tu lis ailleurs » reminder (DESIGN.md: away-banner), with « ↩ Revenir »; always one line high. */
export function AwayBanner({ readingNumber, playing, away, onReturn }: AwayBannerProps) {
  const shown = away && playing !== null
  return (
    <div className={shown ? styles.away : `${styles.away} ${styles.hidden}`} aria-hidden={shown ? undefined : true}>
      <p className={styles.text} role={shown ? 'status' : undefined}>
        {shown && (
          <>
            {AWAY_READING_LABEL}
            {readingNumber === null ? (
              READING_PREAMBLE_LABEL
            ) : (
              <>
                {AWAY_SCENE_ARTICLE}
                <b>{sceneLabel(readingNumber)}</b>
              </>
            )}
            {playing.deduced ? AWAY_PLAYING_DEDUCED_LABEL : AWAY_PLAYING_LABEL}
            <b>
              {sceneLabel(playing.number)}
              {TITLE_SEPARATOR}
              {playing.title || UNTITLED_SCENE_LABEL}
            </b>
          </>
        )}
      </p>
      <Button variant="primary" onClick={onReturn} disabled={!shown} tabIndex={shown ? undefined : -1}>
        {RETURN_LABEL}
      </Button>
    </div>
  )
}
