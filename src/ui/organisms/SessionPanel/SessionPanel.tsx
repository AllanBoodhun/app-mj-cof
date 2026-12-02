import styles from './SessionPanel.module.scss'

/** Right-hand column of the session screen, reserved: lot 8 fills it (PJ, PNJ, places, sheets). */
export function SessionPanel() {
  return <aside className={styles.panel} aria-label="Panneau de séance" />
}
