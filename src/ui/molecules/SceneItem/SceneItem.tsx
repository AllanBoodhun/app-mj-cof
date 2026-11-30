import styles from './SceneItem.module.scss'

export interface SceneItemProps {
  /** 1-based rank of the scene within the session. */
  number: number
  title: string
}

export function SceneItem({ number, title }: SceneItemProps) {
  return (
    <li className={styles.item}>
      <span className={styles.number}>{number}</span>
      <span className={styles.title}>{title || '(scène sans titre)'}</span>
    </li>
  )
}
