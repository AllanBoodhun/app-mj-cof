import { Button } from '../../atoms/Button'
import { PLAYED_SESSION_TAG, PROPOSED_SESSION_TAG, SESSION_PICKER_LABEL, sessionLabel } from '../../labels'
import { useListboxPicker } from '../../useListboxPicker'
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
  /** Under the one-column width, the button and the options are targets for the finger (the home). */
  touch?: boolean
}

/**
 * Heading of the outline as a button « Séance 05 · Titre ▾ » that opens the
 * list of sessions. The list is shown in the flow of the outline, so
 * it never covers nor moves the reading. Keyboard: Enter or the arrows open
 * it, the arrows move, Enter chooses, Escape closes without changing anything.
 */
export function SessionPicker({ number, title, sessions, onChoose, touch = false }: SessionPickerProps) {
  const currentIndex = Math.max(
    sessions.findIndex((session) => session.number === number),
    0,
  )
  // The active option is kept by its `NN`, not its rank: a session added or removed while the
  // list is open never shifts it. When it leaves the list, no option is active (-1).
  const picker = useListboxPicker<number | null>({
    count: sessions.length,
    currentIndex,
    keyAt: (index) => sessions[index]?.number ?? null,
    indexOf: (key) => (key === null ? -1 : sessions.findIndex((session) => session.number === key)),
    onPick: (index) => {
      const session = sessions[index]
      if (session && session.number !== number) onChoose(session.number)
    },
  })

  return (
    <div className={[styles.picker, touch && styles.touch].filter(Boolean).join(' ')} onBlur={picker.onBlur}>
      <Button
        ref={picker.buttonRef}
        variant="secondary"
        className={styles.button}
        aria-haspopup="listbox"
        aria-expanded={picker.open}
        aria-controls={picker.listId}
        onClick={picker.toggle}
        onKeyDown={picker.onButtonKeyDown}
      >
        <span className={styles.label}>{sessionLabel(number, title)}</span>
        <span aria-hidden="true">▾</span>
      </Button>
      <ul
        ref={picker.listRef}
        id={picker.listId}
        role="listbox"
        aria-label={SESSION_PICKER_LABEL}
        aria-activedescendant={picker.activeDescendant}
        tabIndex={-1}
        hidden={!picker.open}
        className={styles.list}
        onKeyDown={picker.onListKeyDown}
      >
        {sessions.map((session, index) => (
          <li
            key={session.number}
            id={picker.optionId(index)}
            role="option"
            aria-selected={session.number === number}
            className={[styles.option, index === picker.active && styles.active, session.number === number && styles.current]
              .filter(Boolean)
              .join(' ')}
            onClick={() => picker.choose(index)}
            onMouseMove={() => picker.setActive(index)}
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
