import type { ReactNode } from 'react'
import { Button } from '../../atoms/Button'
import { Message } from '../../atoms/Message'
import styles from './StatusNotice.module.scss'

export interface StatusNoticeAction {
  label: string
  onClick: () => void
  disabled?: boolean
}

export interface StatusNoticeProps {
  tone?: 'info' | 'warning'
  children: ReactNode
  /** Technical detail shown under the message (e.g. Google's raw error). */
  detail?: string
  /** Optional action under the message, e.g. « Se reconnecter ». */
  action?: StatusNoticeAction
  /** Optional short list under the message (e.g. diagnostics). */
  items?: string[]
}

/** A non-blocking status (offline, refresh failed…) with an optional action. */
export function StatusNotice({ tone = 'info', children, detail, action, items }: StatusNoticeProps) {
  return (
    <div className={styles.notice}>
      <Message tone={tone} detail={detail}>
        {children}
      </Message>
      {items && items.length > 0 && (
        <ul className={styles.items}>
          {items.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      )}
      {action && (
        <div>
          <Button variant="secondary" onClick={action.onClick} disabled={action.disabled}>
            {action.label}
          </Button>
        </div>
      )}
    </div>
  )
}
