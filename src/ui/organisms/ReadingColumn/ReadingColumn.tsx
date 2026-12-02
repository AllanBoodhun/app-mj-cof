import type { ReactNode } from 'react'
import type { Block, Preparation } from '../../../domain/preparation'
import { UNTITLED_PART_LABEL } from '../../labels'
import { SceneHeading } from '../../molecules/SceneHeading'
import { stableKeys } from '../../stableKeys'
import { PREAMBLE_ANCHOR, sceneAnchor } from './sceneAnchor'
import styles from './ReadingColumn.module.scss'

export interface ReadingColumnProps {
  preparation: Preparation
  /** Renders a list of blocks (the page passes `BlockList`: organisms never import each other, AD-14). */
  renderBlocks: (blocks: readonly Block[]) => ReactNode
}

/** The whole preparation in reading order: preamble, then each part and its scenes, one anchor per scene. */
export function ReadingColumn({ preparation, renderBlocks }: ReadingColumnProps) {
  const partKeys = stableKeys(preparation.parts.map((part) => part.title))
  return (
    <article className={styles.reading}>
      {preparation.preamble.length > 0 && <div className={styles.preamble} {...PREAMBLE_ANCHOR}>
          {renderBlocks(preparation.preamble)}
        </div>}
      {preparation.parts.map((part, partIndex) => {
        const sceneKeys = stableKeys(part.scenes.map((scene) => scene.title))
        return (
          <div key={partKeys[partIndex]} className={styles.part}>
            <p className={styles.partLabel}>{part.title || UNTITLED_PART_LABEL}</p>
            {part.blocks.length > 0 && renderBlocks(part.blocks)}
            {part.scenes.map((scene, sceneIndex) => {
              const { number } = scene
              return (
                <section key={sceneKeys[sceneIndex]} className={styles.scene} {...sceneAnchor(number)}>
                  <SceneHeading number={number} title={scene.title} />
                  {renderBlocks(scene.blocks)}
                </section>
              )
            })}
          </div>
        )
      })}
      {preparation.parts.length > 0 && (
        // Room after the last scene, so that the outline and « ↩ Revenir » bring any scene, the last one included, to the top.
        <div className={styles.endSpace} aria-hidden="true" />
      )}
    </article>
  )
}
