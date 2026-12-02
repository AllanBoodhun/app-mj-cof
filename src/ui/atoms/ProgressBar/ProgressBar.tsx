import styles from './ProgressBar.module.scss'

export interface ProgressBarProps {
  /** Steps reached, from 0 to `max`. */
  value: number
  max: number
  /** Accessible name of the bar. */
  label: string
}

/** Thin bar filled in the accent colour (DESIGN.md: scene-progress-bar). */
export function ProgressBar({ value, max, label }: ProgressBarProps) {
  const ratio = max > 0 ? Math.min(Math.max(value / max, 0), 1) : 0
  return (
    <div
      className={styles.track}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
    >
      <div className={styles.fill} style={{ width: `${ratio * 100}%` }} />
    </div>
  )
}
