import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import type { NameHit } from '../../../app/session'
import { EntityAvatar } from '../../atoms/EntityAvatar'
import { ENTITY_GROUP_LABELS, NO_SEARCH_RESULT, placeSummaryLabel, SEARCH_LABEL, SEARCH_PLACEHOLDER, SEARCH_RESULTS_LABEL } from '../../labels'
import { EntityOrigin } from '../../molecules/EntityOrigin'
import { groupHits } from './searchGroups'
import { searchKeyAction } from './searchKeys'
import styles from './SearchBar.module.scss'

export interface SearchBarProps {
  /** Names matching a query, best first (AD-1: given by the application). */
  search: (query: string) => NameHit[]
  /** Called with the key of the result Allan chooses. */
  onChoose: (key: string) => void
  /** Called on Escape or a click outside the bar. */
  onClose: () => void
}

/**
 * The Ctrl+K search bar, shown over the screen in a fixed position: nothing under it moves
 * nor scrolls. A field (combobox) and its results (listbox), grouped by kind (PJ, PNJ,
 * Lieux, Factions, Aussi cités), each with its origin and excerpt (a place: then its PNJ
 * and its sessions); one active result over the whole list, the first one shown.
 * Arrows, Home and End move, Enter or a click opens, Escape or a click outside closes;
 * Tab stays in the field (the bar is modal).
 */
export function SearchBar({ search, onChoose, onClose }: SearchBarProps) {
  const id = useId()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  // A refresh gives another `search`: the results change under the same text, the first one is active again.
  const [searched, setSearched] = useState(() => search)
  if (searched !== search) {
    setSearched(() => search)
    setActive(0)
  }
  const groups = useMemo(() => groupHits(search(query)), [search, query])
  // The results as shown, group after group: the arrows go from one group to the next.
  const hits = useMemo(() => groups.flatMap((group) => group.hits), [groups])
  const current = hits.length === 0 ? -1 : Math.min(active, hits.length - 1)
  const barRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useLayoutEffect(() => {
    inputRef.current?.focus({ preventScroll: true })
  }, [])

  // A click outside the bar closes it, without changing anything.
  useEffect(() => {
    const onPointerDown = (event: globalThis.MouseEvent) => {
      if (!barRef.current?.contains(event.target as Node | null)) onClose()
    }
    document.addEventListener('mousedown', onPointerDown, true)
    return () => document.removeEventListener('mousedown', onPointerDown, true)
  }, [onClose])

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const action = searchKeyAction(event.key, current, hits.length)
    if (action.type === 'none') return
    event.preventDefault()
    // Escape belongs to the search: it must not also close the card open in the panel.
    if (action.type === 'close') {
      event.stopPropagation()
      onClose()
    }
    if (action.type === 'move') setActive(action.index)
    const chosen = action.type === 'choose' ? hits[action.index] : undefined
    if (chosen) onChoose(chosen.key)
  }

  // A press in the bar, off the field, keeps the focus in the field (a click on a result then chooses it).
  const keepFocus = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target !== inputRef.current) event.preventDefault()
  }

  const listId = `${id}-results`
  const optionId = (index: number) => `${id}-option-${index}`
  const typed = query.trim() !== ''
  return (
    <div ref={barRef} role="dialog" aria-modal="true" aria-label={SEARCH_LABEL} className={styles.bar} onMouseDown={keepFocus}>
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-label={SEARCH_LABEL}
        aria-autocomplete="list"
        aria-expanded={hits.length > 0}
        aria-controls={listId}
        aria-activedescendant={current >= 0 ? optionId(current) : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder={SEARCH_PLACEHOLDER}
        className={styles.input}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setActive(0)
        }}
        onKeyDown={onKeyDown}
      />
      <ul id={listId} role="listbox" aria-label={SEARCH_RESULTS_LABEL} className={styles.results} hidden={hits.length === 0}>
        {groups.map((group) => {
          const groupId = `${id}-group-${group.kind}`
          return (
            <li key={group.kind} role="presentation" className={styles.group}>
              <span id={groupId} role="presentation" className={styles.groupTitle}>
                {ENTITY_GROUP_LABELS[group.kind]}
              </span>
              <ul role="group" aria-labelledby={groupId} className={styles.groupList}>
                {group.hits.map((hit) => {
                  const index = hits.indexOf(hit)
                  const place = hit.place && placeSummaryLabel(hit.place.npcs.map((npc) => npc.name), hit.place.sessions.map((s) => s.number))
                  return (
                    <li
                      key={hit.key}
                      id={optionId(index)}
                      role="option"
                      aria-selected={index === current}
                      className={index === current ? `${styles.option} ${styles.active}` : styles.option}
                      onClick={() => onChoose(hit.key)}
                      onMouseMove={() => setActive(index)}
                    >
                      <EntityAvatar name={hit.name} kind={hit.kind} />
                      <span className={styles.text}>
                        <span className={styles.name}>{hit.name}</span>
                        {hit.origin && <EntityOrigin origin={hit.origin} />}
                        {place && <span className={styles.place}>{place}</span>}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </li>
          )
        })}
      </ul>
      {typed && hits.length === 0 && (
        <p role="status" className={styles.empty}>
          {NO_SEARCH_RESULT}
        </p>
      )}
    </div>
  )
}
