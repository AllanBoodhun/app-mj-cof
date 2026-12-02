import type { Part } from '../../../domain/preparation'
import { UNTITLED_PART_LABEL } from '../../labels'
import { OutlineStep } from '../../molecules/OutlineStep'
import styles from './SessionOutline.module.scss'

export interface SessionOutlineProps {
  /** Session heading, e.g. `Séance 02 · La crypte`. */
  heading: string
  /** Secondary line, e.g. the adventure name. */
  meta?: string
  parts: readonly Part[]
  /** Called with the 1-based rank of the scene in the session. */
  onSelectScene: (number: number) => void
}

/** Outline of the session: parts as labels, scenes as buttons that scroll the reading column. */
export function SessionOutline({ heading, meta, parts, onSelectScene }: SessionOutlineProps) {
  return (
    <nav className={styles.outline} aria-labelledby="session-outline-title">
      <header className={styles.header}>
        <h2 id="session-outline-title" className={styles.heading}>
          {heading}
        </h2>
        {meta && <p className={styles.meta}>{meta}</p>}
      </header>
      {parts.length === 0 && <p className={styles.meta}>Cette préparation n'a encore ni partie (#) ni scène (##).</p>}
      {parts.map((part, partIndex) => (
        <div key={partIndex} className={styles.part}>
          <h3 className={styles.partLabel}>{part.title || UNTITLED_PART_LABEL}</h3>
          <ol className={styles.scenes}>
            {part.scenes.map((scene, sceneIndex) => {
              const { number } = scene
              return (
                <OutlineStep key={sceneIndex} number={number} title={scene.title} onSelect={() => onSelectScene(number)} />
              )
            })}
          </ol>
        </div>
      ))}
    </nav>
  )
}
