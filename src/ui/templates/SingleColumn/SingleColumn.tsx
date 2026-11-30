import type { ReactNode } from 'react'
import styles from './SingleColumn.module.scss'

export interface SingleColumnProps {
  title: string
  children: ReactNode
}

/** One centred reading column with a page title. No data. */
export function SingleColumn({ title, children }: SingleColumnProps) {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>{title}</h1>
      </header>
      <main className={styles.main}>{children}</main>
    </div>
  )
}
