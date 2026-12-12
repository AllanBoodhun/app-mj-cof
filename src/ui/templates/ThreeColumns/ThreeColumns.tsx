import type { ReactNode, Ref } from 'react'
import styles from './ThreeColumns.module.scss'

export interface ThreeColumnsProps {
  title: string
  outline: ReactNode
  /** Banners and status line above the reading, of fixed height: they never scroll nor move the text. */
  readingHeader?: ReactNode
  reading: ReactNode
  /** Notes bar under the reading, outside its scroll: it never moves the text. */
  readingFooter?: ReactNode
  panel: ReactNode
  /** The reading column, the only one the outline scrolls. */
  readingRef?: Ref<HTMLElement>
}

/** Session screen layout: outline, reading and panel, full height, each scrolling on its own. No data. */
export function ThreeColumns({ title, outline, readingHeader, reading, readingFooter, panel, readingRef }: ThreeColumnsProps) {
  return (
    <div className={styles.screen}>
      <div className={styles.outline}>
        <h1 className={styles.title}>{title}</h1>
        {outline}
      </div>
      <div className={styles.readingColumn}>
        <div className={styles.readingHeader}>{readingHeader}</div>
        <main ref={readingRef} className={styles.reading}>
          <div className={styles.readingInner}>{reading}</div>
        </main>
        {readingFooter && <div className={styles.readingFooter}>{readingFooter}</div>}
      </div>
      <div className={styles.panel}>{panel}</div>
    </div>
  )
}
