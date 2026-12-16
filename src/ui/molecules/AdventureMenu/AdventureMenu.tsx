import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { Button } from '../../atoms/Button'
import { ADVENTURE_MENU_LABEL, OPEN_ADVENTURE_TAG } from '../../labels'
import { pickerKeyAction } from '../SessionPicker/pickerKeys'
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
 * Same keyboard as `SessionPicker`. Inactive offline or in a tab that does not lead: the list says why.
 */
export function AdventureMenu({ adventure, adventures, onChoose, disabledNote, busy = false, headingId, headingClassName }: AdventureMenuProps) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const currentIndex = Math.max(adventures.indexOf(adventure), 0)
  const [active, setActive] = useState(currentIndex)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const inactive = disabledNote !== null || busy

  useEffect(() => {
    if (open) listRef.current?.focus({ preventScroll: true })
  }, [open])

  const show = () => {
    setActive(currentIndex)
    setOpen(true)
  }
  const close = (focusButton: boolean) => {
    setOpen(false)
    if (focusButton) buttonRef.current?.focus({ preventScroll: true })
  }
  const choose = (index: number) => {
    if (inactive) return
    const name = adventures[index]
    close(true)
    if (name !== undefined && name !== adventure) onChoose(name)
  }

  const onButtonKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    show()
  }

  const onListKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const action = pickerKeyAction(event.key, active, adventures.length)
    if (action.type === 'none') return
    if (action.type !== 'close' || event.key !== 'Tab') event.preventDefault()
    if (event.key === 'Escape') event.stopPropagation()
    if (action.type === 'move') setActive(action.index)
    if (action.type === 'choose') choose(action.index)
    if (action.type === 'close') close(event.key === 'Escape')
  }

  // A click or Tab outside the menu closes the list without changing anything.
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false)
  }

  const optionId = (index: number) => `${id}-option-${index}`
  return (
    <div className={styles.menu} onBlur={onBlur}>
      <h2 id={headingId} className={headingClassName}>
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
          <span className={styles.label}>{adventure}</span>
          <span aria-hidden="true">▾</span>
        </Button>
      </h2>
      {disabledNote !== null && (
        <p id={`${id}-note`} role="status" className={styles.note} hidden={!open}>
          {disabledNote}
        </p>
      )}
      <ul
        ref={listRef}
        id={`${id}-list`}
        role="listbox"
        aria-label={ADVENTURE_MENU_LABEL}
        aria-describedby={disabledNote !== null ? `${id}-note` : undefined}
        aria-disabled={inactive || undefined}
        aria-activedescendant={open ? optionId(active) : undefined}
        tabIndex={-1}
        hidden={!open}
        className={styles.list}
        onKeyDown={onListKeyDown}
      >
        {adventures.map((name, index) => (
          <li
            key={name}
            id={optionId(index)}
            role="option"
            aria-selected={name === adventure}
            aria-disabled={inactive || undefined}
            className={[styles.option, index === active && styles.active, name === adventure && styles.current, inactive && styles.inactive]
              .filter(Boolean)
              .join(' ')}
            onClick={() => choose(index)}
            onMouseMove={() => setActive(index)}
          >
            <span className={styles.optionLabel}>{name}</span>
            {name === adventure && <span className={styles.tag}>{OPEN_ADVENTURE_TAG}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}
