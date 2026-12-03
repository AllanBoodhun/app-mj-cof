import { sceneLabel, TITLE_SEPARATOR, UNTITLED_SCENE_LABEL } from '../../labels'
import styles from './SceneHeading.module.scss'

export interface SceneHeadingProps {
  /** 1-based rank of the scene within the session, shown in the accent colour. */
  number: number
  title: string
}

/** Scene title of the reading column: spaced capitals, the most visible landmark of the screen. */
export function SceneHeading({ number, title }: SceneHeadingProps) {
  return (
    <h2 className={styles.heading}>
      <span className={styles.number}>{sceneLabel(number)}</span>
      {TITLE_SEPARATOR}
      {title || UNTITLED_SCENE_LABEL}
    </h2>
  )
}
