import type { Outline as OutlineModel } from '../../../domain/preparation'
import { SceneItem } from '../../molecules/SceneItem'
import styles from './Outline.module.scss'

export interface OutlineProps {
  /** Session heading, e.g. `Séance 02 · Le pont`. */
  heading: string
  /** Secondary line, e.g. the adventure name. */
  meta?: string
  outline: OutlineModel
}

/** Rank of the first scene of each part, scenes being numbered across the whole session. */
function firstSceneNumbers(outline: OutlineModel): number[] {
  const firsts: number[] = []
  let next = 1
  for (const part of outline.parts) {
    firsts.push(next)
    next += part.scenes.length
  }
  return firsts
}

export function Outline({ heading, meta, outline }: OutlineProps) {
  const firsts = firstSceneNumbers(outline)
  return (
    <section className={styles.outline} aria-labelledby="outline-title">
      <header className={styles.header}>
        <h2 id="outline-title" className={styles.heading}>
          {heading}
        </h2>
        {meta && <p className={styles.meta}>{meta}</p>}
      </header>
      {outline.parts.length === 0 && (
        <p className={styles.meta}>Cette préparation n'a encore ni partie (#) ni scène (##).</p>
      )}
      {outline.parts.map((part, partIndex) => (
        <div key={partIndex} className={styles.part}>
          <h3 className={styles.partLabel}>{part.title || '(partie sans titre)'}</h3>
          <ol className={styles.scenes}>
            {part.scenes.map((scene, sceneIndex) => (
              <SceneItem key={sceneIndex} number={firsts[partIndex] + sceneIndex} title={scene} />
            ))}
          </ol>
        </div>
      ))}
    </section>
  )
}
