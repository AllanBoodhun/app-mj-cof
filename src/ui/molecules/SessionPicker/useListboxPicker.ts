import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { pickerKeyAction } from './pickerKeys'

export interface ListboxPickerOptions<K> {
  /** Number of options in the list. */
  count: number
  /** Rank of the option the list opens on. */
  currentIndex: number
  /** Key that keeps the active option from one render to the next, for the option at a rank. */
  keyAt: (index: number) => K
  /** Rank of the option with a key, -1 when it has left the list. */
  indexOf: (key: K) => number
  /** True when nothing can be chosen: the list opens and moves, but Enter and the click do nothing. */
  inactive?: boolean
  /** Called with the rank chosen, once the list is closed and the focus back on the button. */
  onPick: (index: number) => void
}

/**
 * Logic of a button that opens a listbox in the flow of the page, shared by `SessionPicker` and
 * `AdventureMenu`. Keyboard: the arrows on the button open it, the arrows, Home and End move,
 * Enter and Space choose, Escape closes and gives the focus back, Tab and a click outside close.
 */
export function useListboxPicker<K>({ count, currentIndex, keyAt, indexOf, inactive = false, onPick }: ListboxPickerOptions<K>) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [activeKey, setActiveKey] = useState<K>(() => keyAt(currentIndex))
  const active = indexOf(activeKey)
  const setActive = (index: number) => setActiveKey(keyAt(index))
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
    if (inactive) return
    close(true)
    onPick(index)
  }

  const onButtonKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    show()
  }

  const onListKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const action = pickerKeyAction(event.key, active, count)
    if (action.type === 'none') return
    if (action.type !== 'close' || event.key !== 'Tab') event.preventDefault()
    // Escape belongs to the list: it must not also reach the page (e.g. close the card open in the panel).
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
  return {
    id,
    listId: `${id}-list`,
    open,
    active,
    activeDescendant: open && active >= 0 ? optionId(active) : undefined,
    setActive,
    buttonRef,
    listRef,
    toggle: () => (open ? close(false) : show()),
    choose,
    onButtonKeyDown,
    onListKeyDown,
    onBlur,
    optionId,
  }
}
