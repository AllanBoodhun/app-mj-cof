import type { KeyboardEvent, Ref } from 'react'
import { NOTE_FIELD_LABEL, NOTE_HOUSE_RULE, NOTE_PLACEHOLDER } from '../../labels'
import styles from './NotesBar.module.scss'

/** `edit`: Allan types; `sending`: the text stays, read-only; `disabled`: this tab cannot note. */
export type NotesBarMode = 'edit' | 'sending' | 'disabled'

export interface NotesBarProps {
  /** Where the next note goes, e.g. « Séance 02 · rattaché à La porte scellée ». */
  target: string
  value: string
  onChange: (value: string) => void
  /** Enter in the field, while in `edit` mode; `marked` for Ctrl+Enter (Cmd+Enter on a Mac). */
  onSubmit: (marked: boolean) => void
  mode: NotesBarMode
  /** Status line under the field (« Envoi… », « Noté. », a failure); empty keeps its height. */
  status: string
  /** The « Règle maison » toggle is on: the next note is marked `#regle-maison`. */
  houseRule: boolean
  onToggleHouseRule: () => void
  /** The field, for the shortcut that focuses it. */
  fieldRef: Ref<HTMLInputElement>
}

/** True for Enter, plain or with Ctrl or Cmd, not with Shift nor while an input method composes a character. */
const isSubmit = (event: KeyboardEvent<HTMLInputElement>) =>
  event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229

/**
 * Notes bar under the reading: one field, the « Règle maison » toggle, the session
 * and scene the note goes to, and a status line. Of the same height in every
 * state, it never moves the reading.
 */
export function NotesBar({ target, value, onChange, onSubmit, mode, status, houseRule, onToggleHouseRule, fieldRef }: NotesBarProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!isSubmit(event)) return
    event.preventDefault()
    if (mode === 'edit') onSubmit(event.ctrlKey || event.metaKey)
  }
  return (
    <div className={styles.bar}>
      <div className={styles.row}>
        <input
          ref={fieldRef}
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
        <button type="button" className={styles.houseRule} aria-pressed={houseRule} onClick={onToggleHouseRule} disabled={mode !== 'edit'}>
          {NOTE_HOUSE_RULE}
        </button>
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
