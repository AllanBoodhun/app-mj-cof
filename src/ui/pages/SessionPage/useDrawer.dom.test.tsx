// @vitest-environment happy-dom
import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { render } from './SessionPage.testkit'
import { useDrawer } from './useDrawer'

type Drawer = ReturnType<typeof useDrawer>

/** Renders `useDrawer` and gives its latest value, and a re-render with other inputs. */
function mountDrawer(oneColumn: boolean, sheetOpen = false) {
  const state: { current: Drawer | null } = { current: null }
  function Probe(props: { oneColumn: boolean; sheetOpen: boolean }) {
    state.current = useDrawer(props.oneColumn, props.sheetOpen)
    return null
  }
  const page = render(<Probe oneColumn={oneColumn} sheetOpen={sheetOpen} />)
  const get = () => {
    if (!state.current) throw new Error('not rendered')
    return state.current
  }
  return {
    get,
    rerender: (next: { oneColumn: boolean; sheetOpen?: boolean }) =>
      act(() => page.root.render(<Probe oneColumn={next.oneColumn} sheetOpen={next.sheetOpen ?? false} />)),
  }
}

/** Escape pressed on the page; `prevented` as a list or a card that kept it would leave it. */
function escape(prevented = false) {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
  if (prevented) event.preventDefault()
  act(() => void document.body.dispatchEvent(event))
}

describe('useDrawer: the one drawer open of the session page (AD-16)', () => {
  it('a plain « n » outside a text field closes the drawer, without taking the key from the note shortcut', () => {
    const drawer = mountDrawer(true)
    act(() => drawer.get().toggle('outline'))
    const field = document.createElement('input')
    document.body.append(field)

    const inField = new KeyboardEvent('keydown', { key: 'n', bubbles: true, cancelable: true })
    act(() => void field.dispatchEvent(inField))
    expect(drawer.get().drawer).toBe('outline')

    const n = new KeyboardEvent('keydown', { key: 'n', bubbles: true, cancelable: true })
    act(() => void document.body.dispatchEvent(n))
    expect(drawer.get().drawer).toBeNull()
    expect(n.defaultPrevented).toBe(false)
  })

  it('one at a time: opening one closes the other, its own button closes it', () => {
    const drawer = mountDrawer(true)
    expect(drawer.get().drawer).toBeNull()

    act(() => drawer.get().toggle('outline'))
    expect(drawer.get().drawer).toBe('outline')
    act(() => drawer.get().toggle('panel'))
    expect(drawer.get().drawer).toBe('panel')
    act(() => drawer.get().toggle('panel'))
    expect(drawer.get().drawer).toBeNull()
  })

  it('closing: closes the drawer, then acts', () => {
    const drawer = mountDrawer(true)
    act(() => drawer.get().toggle('outline'))
    const chosen: number[] = []

    act(() => drawer.get().closing((number: number) => chosen.push(number))(3))

    expect(chosen).toEqual([3])
    expect(drawer.get().drawer).toBeNull()
  })

  it('over the threshold, none; back under it, none opens on its own', () => {
    const drawer = mountDrawer(true)
    act(() => drawer.get().toggle('panel'))

    drawer.rerender({ oneColumn: false })
    expect(drawer.get().drawer).toBeNull()
    drawer.rerender({ oneColumn: true })
    expect(drawer.get().drawer).toBeNull()
  })

  it('Escape closes the drawer, unless a card is open or something inner already took it', () => {
    const drawer = mountDrawer(true)
    act(() => drawer.get().toggle('panel'))

    drawer.rerender({ oneColumn: true, sheetOpen: true })
    escape()
    expect(drawer.get().drawer).toBe('panel')

    drawer.rerender({ oneColumn: true, sheetOpen: false })
    escape(true)
    expect(drawer.get().drawer).toBe('panel')

    escape()
    expect(drawer.get().drawer).toBeNull()
  })

  it('show: opens the side and gives the focus to its origin when the drawer closes; its own button forgets the origin', () => {
    const drawer = mountDrawer(true)
    const origin = document.createElement('button')
    document.body.append(origin)

    act(() => drawer.get().show('panel', origin))
    expect(drawer.get().drawer).toBe('panel')
    act(() => drawer.get().close())
    expect(document.activeElement).toBe(origin)

    act(() => drawer.get().show('panel', origin))
    act(() => drawer.get().toggle('panel'))
    act(() => drawer.get().toggle('panel'))
    act(() => drawer.get().close())
    origin.blur()
    expect(document.activeElement).not.toBe(origin)
  })

  it('show: a vanished origin, the body, a text field (« n ») or the threshold crossed upwards take no focus', () => {
    const drawer = mountDrawer(true)
    const gone = document.createElement('button')
    document.body.append(gone)
    act(() => drawer.get().show('panel', gone))
    gone.remove()
    act(() => drawer.get().close())
    expect(document.activeElement).toBe(document.body)

    const field = document.createElement('input')
    const origin = document.createElement('button')
    document.body.append(field, origin)
    act(() => drawer.get().show('panel', origin))
    field.focus()
    act(() => drawer.get().close())
    expect(document.activeElement).toBe(field)

    act(() => drawer.get().show('panel', document.body))
    act(() => drawer.get().close())
    expect(document.activeElement).toBe(field)

    act(() => drawer.get().show('panel', origin))
    field.blur()
    drawer.rerender({ oneColumn: false })
    expect(document.activeElement).not.toBe(origin)
  })

  it('show: a no-op over the one-column width', () => {
    const drawer = mountDrawer(false)
    act(() => drawer.get().show('panel', document.body))
    expect(drawer.get().drawer).toBeNull()
  })
})
