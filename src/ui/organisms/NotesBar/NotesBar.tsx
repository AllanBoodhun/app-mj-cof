import type { KeyboardEvent } from 'react'
import { NOTE_FIELD_LABEL, NOTE_PLACEHOLDER } from '../../labels'
import styles from './NotesBar.module.scss'

/** `edit`: Allan types; `sending`: the text stays, read-only; `disabled`: this tab cannot note. */
export type NotesBarMode = 'edit' | 'sending' | 'disabled'

export interface NotesBarProps {
  /** Where the next note goes, e.g. « Séance 02 · rattaché à La porte scellée ». */
  target: string
  value: string
  onChange: (value: string) => void
  /** Enter in the field, while in `edit` mode. */
  onSubmit: () => void
  mode: NotesBarMode
  /** Status line under the field (« Envoi… », « Noté. », a failure); empty keeps its height. */
  status: string
}

/** True for a plain Enter, not while an input method composes a character. */
const isSubmit = (event: KeyboardEvent<HTMLInputElement>) =>
  event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229

/**
 * Notes bar under the reading: one field, the session and scene the note goes
 * to, and a status line. Of the same height in every state, it never moves the reading.
 */
export function NotesBar({ target, value, onChange, onSubmit, mode, status }: NotesBarProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!isSubmit(event)) return
    event.preventDefault()
    if (mode === 'edit') onSubmit()
  }
  return (
    <div className={styles.bar}>
      <div className={styles.row}>
        <input
          className={styles.field}
          aria-label={NOTE_FIELD_LABEL}
          placeholder={NOTE_PLACEHOLDER}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          readOnly={mode === 'sending'}
          disabled={mode === 'disabled'}
          autoComplete="off"
        />
        <p className={styles.target} title={target}>
          {target}
        </p>
      </div>
      <p className={styles.status} role="status" title={status || undefined}>
        {status}
      </p>
    </div>
  )
}
