import { useId, useState, type MouseEvent, type PointerEvent, type ReactNode, type Ref } from 'react'
import { DrawerBar } from './DrawerBar'
import { useDrawerFocus, type DrawerSide } from './useDrawerFocus'
import styles from './ThreeColumns.module.scss'

export type { DrawerSide } from './useDrawerFocus'

export interface ThreeColumnsProps {
  title: string
  outline: ReactNode
  /** Banners and status line above the reading, of fixed height: they never scroll nor move the text. */
  readingHeader?: ReactNode
  reading: ReactNode
  /** Notes bar under the reading, outside its scroll: it never moves the text. */
  readingFooter?: ReactNode
  panel: ReactNode
  /** The reading column, the only one the outline scrolls. */
  readingRef?: Ref<HTMLElement>
  /** Under the one-column width (AD-16): the reading alone, the outline and the panel in drawers. */
  oneColumn?: boolean
  /** The drawer open, held by the page; ignored over the one-column width. */
  drawer?: DrawerSide | null
  /** A button of the bar: opens its drawer, or closes it when it is open. */
  onToggleDrawer?: (side: DrawerSide) => void
  /** A touch on the scrim over the reading (the page ignores it while something over the drawer is open). */
  onCloseDrawer?: () => void
  /** Labels of the two buttons of the bar. */
  drawerLabels?: Record<DrawerSide, string>
}

const NO_LABELS: Record<DrawerSide, string> = { outline: '', panel: '' }
const noop = () => {}

/**
 * Session screen layout: outline, reading and panel, full height, each scrolling on its own. No data.
 * Under the one-column width, a bar of two buttons over the reading opens the outline from the left
 * or the panel from the right, over the reading and its scrim: the reading keeps its width.
 */
export function ThreeColumns({
  title,
  outline,
  readingHeader,
  reading,
  readingFooter,
  panel,
  readingRef,
  oneColumn = false,
  drawer = null,
  onToggleDrawer = noop,
  onCloseDrawer = noop,
  drawerLabels = NO_LABELS,
}: ThreeColumnsProps) {
  const id = useId()
  const open = oneColumn ? drawer : null
  const focus = useDrawerFocus(open)
  // The drawers slide only once one was opened or closed in one column: crossing the threshold
  // never shows them sliding away over the reading.
  const [seen, setSeen] = useState({ oneColumn, open })
  const [animated, setAnimated] = useState(false)
  if (seen.oneColumn !== oneColumn || seen.open !== open) {
    setSeen({ oneColumn, open })
    setAnimated(seen.oneColumn === oneColumn)
  }
  const motion = animated && styles.animated
  const ids = { outline: `${id}-outline`, panel: `${id}-panel` }
  // A drawer: a column above the threshold, out of reach while closed under it.
  const drawerProps = (side: DrawerSide) => ({
    ref: focus.drawers[side],
    id: ids[side],
    className: [styles[side], open === side && styles.open, motion].filter(Boolean).join(' '),
    inert: oneColumn && open !== side,
    tabIndex: oneColumn ? -1 : undefined,
  })
  // The touch that closes the drawer is the scrim's alone: nothing under it is clicked nor scrolled.
  // No `preventDefault` here: the search over the drawer still sees the press outside it and closes first.
  const onScrimDown = (event: PointerEvent<HTMLDivElement>) => {
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // No such pointer (a synthetic event): nothing to capture.
    }
    onCloseDrawer()
  }
  // The scrim takes no focus: the browser's mousedown would send the focus given back on closing to the body.
  // Kept while the drawer slides away (the touch ends on it); the search's capture listener still sees it.
  const onScrimMouseDown = (event: MouseEvent<HTMLDivElement>) => event.preventDefault()

  return (
    <div className={styles.screen}>
      {oneColumn && <DrawerBar open={open} onToggle={onToggleDrawer} labels={drawerLabels} ids={ids} buttons={focus.buttons} />}
      {oneColumn && (
        <div
          className={[styles.scrim, open && styles.shown, motion].filter(Boolean).join(' ')}
          data-scrim=""
          aria-hidden="true"
          onPointerDown={open ? onScrimDown : undefined}
          onMouseDown={onScrimMouseDown}
        />
      )}
      <div {...drawerProps('outline')}>
        <h1 className={styles.title}>{title}</h1>
        {outline}
      </div>
      <div className={styles.readingColumn}>
        <div className={styles.readingHeader}>{readingHeader}</div>
        <main ref={readingRef} className={styles.reading}>
          <div className={styles.readingInner}>{reading}</div>
        </main>
        {readingFooter && <div className={styles.readingFooter}>{readingFooter}</div>}
      </div>
      <div {...drawerProps('panel')}>{panel}</div>
    </div>
  )
}
