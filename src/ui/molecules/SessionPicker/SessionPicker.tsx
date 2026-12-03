import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { Button } from '../../atoms/Button'
import { PLAYED_SESSION_TAG, PROPOSED_SESSION_TAG, SESSION_PICKER_LABEL, sessionLabel } from '../../labels'
import { pickerKeyAction } from './pickerKeys'
import styles from './SessionPicker.module.scss'

/** A session the picker offers. */
export interface SessionPickerOption {
  number: number
  title: string
  /** The session has a `Compte-rendu.md`: marked « jouée ». */
  hasReport: boolean
  /** The session the application proposes: marked « proposée ». */
  proposed: boolean
}

export interface SessionPickerProps {
  /** `NN` and title of the session shown. */
  number: number
  title: string
  /** Sessions that have a preparation, from the most recent to the oldest. */
  sessions: readonly SessionPickerOption[]
  /** Called with the `NN` of another session chosen by Allan. */
  onChoose: (number: number) => void
}

/**
 * Heading of the outline as a button « Séance 05 · Titre ▾ » that opens the
 * list of sessions. The list is shown in the flow of the outline, so
 * it never covers nor moves the reading. Keyboard: Enter or the arrows open
 * it, the arrows move, Enter chooses, Escape closes without changing anything.
 */
export function SessionPicker({ number, title, sessions, onChoose }: SessionPickerProps) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const currentIndex = Math.max(
    sessions.findIndex((session) => session.number === number),
    0,
  )
  // The active option is kept by its `NN`, not its rank: a session added or removed while the
  // list is open never shifts it. When it leaves the list, no option is active (-1).
  const [activeNumber, setActiveNumber] = useState<number | null>(sessions[currentIndex]?.number ?? null)
  const active = activeNumber === null ? -1 : sessions.findIndex((session) => session.number === activeNumber)
  const setActive = (index: number) => setActiveNumber(sessions[index]?.number ?? null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  useEffect(() => {
    if (open) listRef.current?.focus({ preventScroll: true })
  }, [open])

  const show = (index = currentIndex) => {
    setActive(index)
    setOpen(true)
  }
  const close = (focusButton: boolean) => {
    setOpen(false)
    if (focusButton) buttonRef.current?.focus({ preventScroll: true })
  }
  const choose = (index: number) => {
    const session = sessions[index]
    close(true)
    if (session && session.number !== number) onChoose(session.number)
  }

  const onButtonKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    show()
  }

  const onListKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const action = pickerKeyAction(event.key, active, sessions.length)
    if (action.type === 'none') return
    if (action.type !== 'close' || event.key !== 'Tab') event.preventDefault()
    // Escape belongs to the picker: it must not also close the card open in the panel.
    if (event.key === 'Escape') event.stopPropagation()
    if (action.type === 'move') setActive(action.index)
    if (action.type === 'choose') choose(action.index)
    if (action.type === 'close') close(event.key === 'Escape')
  }

  // A click or Tab outside the picker closes the list without changing anything.
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false)
  }

  const optionId = (index: number) => `${id}-option-${index}`
  return (
    <div className={styles.picker} onBlur={onBlur}>
      <Button
        ref={buttonRef}
        variant="secondary"
        className={styles.button}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        onClick={() => (open ? close(false) : show())}
        onKeyDown={onButtonKeyDown}
      >
        <span className={styles.label}>{sessionLabel(number, title)}</span>
        <span aria-hidden="true">▾</span>
      </Button>
      <ul
        ref={listRef}
        id={`${id}-list`}
        role="listbox"
        aria-label={SESSION_PICKER_LABEL}
        aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
        tabIndex={-1}
        hidden={!open}
        className={styles.list}
        onKeyDown={onListKeyDown}
      >
        {sessions.map((session, index) => (
          <li
            key={session.number}
            id={optionId(index)}
            role="option"
            aria-selected={session.number === number}
            className={[styles.option, index === active && styles.active, session.number === number && styles.current]
              .filter(Boolean)
              .join(' ')}
            onClick={() => choose(index)}
            onMouseMove={() => setActive(index)}
          >
            <span className={styles.optionLabel}>{sessionLabel(session.number, session.title)}</span>
            {session.proposed && <span className={styles.tag}>{PROPOSED_SESSION_TAG}</span>}
            {session.hasReport && <span className={styles.tag}>{PLAYED_SESSION_TAG}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}
