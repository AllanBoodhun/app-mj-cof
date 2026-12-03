import type { ReactNode } from 'react'
import { DETAIL_PREFIX } from '../../labels'
import styles from './Message.module.scss'

export interface MessageProps {
  tone?: 'info' | 'warning'
  children: ReactNode
  /** Technical detail shown under the message (e.g. Google's raw error). */
  detail?: string
}

export function Message({ tone = 'info', children, detail }: MessageProps) {
  return (
    <div className={`${styles.message} ${styles[tone]}`} role={tone === 'warning' ? 'alert' : 'status'}>
      <p>{children}</p>
      {detail && (
        <p className={styles.detail}>
          {DETAIL_PREFIX}
          {detail}
        </p>
      )}
    </div>
  )
}
