import { Button } from '../../atoms/Button'
import { ADVENTURE_MENU_LABEL, OPEN_ADVENTURE_TAG } from '../../labels'
import { useListboxPicker } from '../SessionPicker/useListboxPicker'
import styles from './AdventureMenu.module.scss'

export interface AdventureMenuProps {
  /** The adventure open. */
  adventure: string
  /** Every adventure of the vault, by alphabetical order. */
  adventures: readonly string[]
  /** Called with another adventure chosen by Allan. */
  onChoose: (name: string) => void
  /** Why the adventures cannot be chosen now (offline, another tab leads), shown in the list; null when they can. */
  disabledNote: string | null
  /** True while a sync runs: the adventures cannot be chosen, without a note. */
  busy?: boolean
  /** ID and class of the heading `<h2>` that holds the button. */
  headingId: string
  headingClassName?: string
}

/**
 * Name of the adventure, on the home (story 3.10), as a button « Nom ▾ » in the heading,
 * that opens the list of the adventures in the flow of the page, the open one marked.
 * Same keyboard as `SessionPicker`, from `useListboxPicker`. Inactive offline or in a tab that does not lead: the list says why.
 */
export function AdventureMenu({ adventure, adventures, onChoose, disabledNote, busy = false, headingId, headingClassName }: AdventureMenuProps) {
  const inactive = disabledNote !== null || busy
  const picker = useListboxPicker<number>({
    count: adventures.length,
    currentIndex: Math.max(adventures.indexOf(adventure), 0),
    keyAt: (index) => index,
    indexOf: (index) => index,
    inactive,
    onPick: (index) => {
      const name = adventures[index]
      if (name !== undefined && name !== adventure) onChoose(name)
    },
  })

  return (
    <div className={styles.menu} onBlur={picker.onBlur}>
      <h2 id={headingId} className={headingClassName}>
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
          <span className={styles.label}>{adventure}</span>
          <span aria-hidden="true">▾</span>
        </Button>
      </h2>
      {disabledNote !== null && (
        <p id={`${picker.id}-note`} role="status" className={styles.note} hidden={!picker.open}>
          {disabledNote}
        </p>
      )}
      <ul
        ref={picker.listRef}
        id={picker.listId}
        role="listbox"
        aria-label={ADVENTURE_MENU_LABEL}
        aria-describedby={disabledNote !== null ? `${picker.id}-note` : undefined}
        aria-disabled={inactive || undefined}
        aria-activedescendant={picker.activeDescendant}
        tabIndex={-1}
        hidden={!picker.open}
        className={styles.list}
        onKeyDown={picker.onListKeyDown}
      >
        {adventures.map((name, index) => (
          <li
            key={name}
            id={picker.optionId(index)}
            role="option"
            aria-selected={name === adventure}
            aria-disabled={inactive || undefined}
            className={[styles.option, index === picker.active && styles.active, name === adventure && styles.current, inactive && styles.inactive]
              .filter(Boolean)
              .join(' ')}
            onClick={() => picker.choose(index)}
            onMouseMove={() => picker.setActive(index)}
          >
            <span className={styles.optionLabel}>{name}</span>
            {name === adventure && <span className={styles.tag}>{OPEN_ADVENTURE_TAG}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}
