import type { Part } from '../../../domain/preparation'
import { Button } from '../../atoms/Button'
import { ProgressBar } from '../../atoms/ProgressBar'
import {
  RECONNECT_LABEL,
  REFRESH_PAUSED_LABEL,
  refreshedAtLabel,
  SCENE_PROGRESS_LABEL,
  UNTITLED_PART_LABEL,
} from '../../labels'
import { OutlineStep } from '../../molecules/OutlineStep'
import styles from './SessionOutline.module.scss'

/** How a scene shows in the outline; several states may hold at once. */
export interface OutlineSceneStatus {
  playing: boolean
  reading: boolean
  done: boolean
}

/** Background refresh state, shown on one discreet line at the bottom of the outline (lot 10). */
export interface OutlineRefreshStatus {
  /** Time of the last successful refresh; nothing shown before the first one. */
  refreshedAt: Date | null
  /** The Google token expired: refreshing waits for a new sign-in. */
  paused: boolean
  onReconnect: () => void
  reconnecting?: boolean
}

export interface SessionOutlineProps {
  /** Session heading, e.g. `Séance 02 · La crypte`. */
  heading: string
  /** Secondary line, e.g. the adventure name. */
  meta?: string
  parts: readonly Part[]
  /** Called with the 1-based rank of the scene in the session. */
  onSelectScene: (number: number) => void
  /** State of each scene by its rank (the page passes the application's rule); none when absent. */
  statusOf?: (number: number) => OutlineSceneStatus
  /** Rank of the scene being played, 0 for none: fills the progress bar under the heading. */
  playingRank?: number
  refresh?: OutlineRefreshStatus
}

/** Outline of the session: parts as labels, scenes as buttons that scroll the reading column. */
export function SessionOutline({
  heading,
  meta,
  parts,
  onSelectScene,
  statusOf,
  playingRank = 0,
  refresh,
}: SessionOutlineProps) {
  const total = parts.reduce((count, part) => count + part.scenes.length, 0)
  return (
    <nav className={styles.outline} aria-labelledby="session-outline-title">
      <header className={styles.header}>
        <h2 id="session-outline-title" className={styles.heading}>
          {heading}
        </h2>
        {meta && <p className={styles.meta}>{meta}</p>}
        {total > 0 && <ProgressBar value={playingRank} max={total} label={SCENE_PROGRESS_LABEL} />}
      </header>
      {parts.length === 0 && <p className={styles.meta}>Cette préparation n'a encore ni partie (#) ni scène (##).</p>}
      {parts.map((part, partIndex) => (
        <div key={partIndex} className={styles.part}>
          <h3 className={styles.partLabel}>{part.title || UNTITLED_PART_LABEL}</h3>
          <ol className={styles.scenes}>
            {part.scenes.map((scene, sceneIndex) => {
              const { number } = scene
              return (
                <OutlineStep
                  key={sceneIndex}
                  number={number}
                  title={scene.title}
                  {...statusOf?.(number)}
                  onSelect={() => onSelectScene(number)}
                />
              )
            })}
          </ol>
        </div>
      ))}
      {refresh?.paused ? (
        <p className={styles.refresh}>
          <span role="status">{REFRESH_PAUSED_LABEL}</span>
          <Button variant="secondary" onClick={refresh.onReconnect} disabled={refresh.reconnecting}>
            {RECONNECT_LABEL}
          </Button>
        </p>
      ) : (
        refresh?.refreshedAt && (
          <p className={styles.refresh}>
            {refreshedAtLabel(refresh.refreshedAt)}
          </p>
        )
      )}
    </nav>
  )
}
