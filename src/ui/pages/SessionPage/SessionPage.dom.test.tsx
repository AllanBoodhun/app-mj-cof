// @vitest-environment happy-dom
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { act, useMemo } from 'react'
import { describe, expect, it } from 'vitest'
import { BACK_TO_LIST_LABEL, DETAILS_LABEL, NO_DIAGNOSTICS, NO_PREPARATION, READ_ERRORS, VAULT_STATUS_TITLE } from '../../labels'
import { mount, mountedPage, PREPARATIONS } from './SessionPage.dom.testkit'
import { render } from './SessionPage.testkit'
import { useEntitySheet } from './useEntitySheet'

// happy-dom computes no layout (every rect is 0): these tests prove that nothing writes the
// scroll position of the reading column, not where a pixel lands (Allan checks that on Pages).
// The search (stories 2.4 to 2.9) is in `SessionPage.search.dom.test.tsx`.

describe('SessionPage: the reading column moves only on a gesture of Allan (story 12)', () => {
  it('Texte inchangé: a refresh that only edits a sheet neither scrolls nor re-anchors the reading', async () => {
    const page = await mountedPage()
    await page.editSheet()

    expect(await page.refresh()).toMatchObject({ status: 'ok' })

    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
    // The content shown is kept: the anchor is not even measured.
    expect(page.measured).not.toHaveBeenCalled()
  })

  it('Texte changé au-dessus: the anchor is measured on the old content, and a gap under 1 px writes nothing', async () => {
    const page = await mountedPage()
    await page.editPreparation((text) => text.replace('## La porte scellée', 'Une ligne ajoutée.\n\n## La porte scellée'))

    expect(await page.refresh()).toMatchObject({ status: 'ok' })

    expect(page.column.textContent).toContain('Une ligne ajoutée.')
    // The anchor was measured while the DOM still held the old text, then happy-dom's gap is 0: no write.
    expect(page.measuredOnOldText()).toBe(true)
    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
  })

  it('Absente puis retour: the reading stays still and the open card stays open', async () => {
    const page = await mountedPage()
    page.openCard('Grimm Forgeval')
    expect(page.cardBack()).not.toBeNull()

    await page.hidePreparation()
    expect(await page.refresh()).toEqual({ status: 'unchanged' })
    expect(page.cardBack()).not.toBeNull()
    expect(page.column.textContent).toContain('Le cimetière sous la lune')

    await page.restorePreparation()
    expect(await page.refresh()).toMatchObject({ status: 'ok' })

    expect(page.cardBack()).not.toBeNull()
    expect(page.column.textContent).toContain('Le cimetière sous la lune')
    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
  })

  it('Fiche ouverte puis fermée: the reading does not move', async () => {
    const page = await mountedPage()
    page.openCard('Grimm Forgeval')
    const back = page.cardBack()
    expect(back).not.toBeNull()
    act(() => back?.click())
    expect(page.cardBack()).toBeNull()

    expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })
  })

  it('Témoin: a click in the outline is seen by the spy', async () => {
    const page = await mountedPage()
    const step = [...page.container.querySelectorAll('nav button')].find((button) => button.textContent?.includes('La porte scellée'))
    if (!(step instanceof HTMLElement)) throw new Error('no outline step')

    act(() => step.click())

    expect(page.scrolled().scrollTo).toHaveLength(1)
  })
})

describe('SessionPage: the reading header keeps its height (story 14)', () => {
  type Page = Awaited<ReturnType<typeof mountedPage>>
  /** The header still holds the very same three nodes: only their texts and buttons changed. */
  const sameHeader = (page: Page, nodes: Element[]) => {
    expect(page.headerNodes()).toHaveLength(3)
    page.headerNodes().forEach((node, index) => expect(node).toBe(nodes[index]))
  }
  const still = (page: Page) => expect(page.scrolled()).toEqual({ writes: [], scrollTo: [] })

  it('Hors ligne puis en ligne: the line says so, then shows its state again', async () => {
    const page = await mountedPage()
    const nodes = page.headerNodes()
    expect(page.statusLine()).toBe('Grimoire à jour')
    expect(page.statusButtons()).toEqual([DETAILS_LABEL])

    await page.setNetwork(false)
    expect(page.statusLine()).toBe('Hors ligne : tu lis la version gardée sur cet appareil.')
    sameHeader(page, nodes)

    await page.setNetwork(true)
    expect(page.statusLine()).toBe('Grimoire à jour')
    sameHeader(page, nodes)
    still(page)
  })

  it('Erreur de lecture: short text and « Se reconnecter » in the line, full message and detail in the view', async () => {
    const page = await mountedPage()
    const nodes = page.headerNodes()
    act(() => page.details().click())

    await page.syncFromView('forbidden')

    expect(page.statusLine()).toBe('Google refuse l’accès au dossier.')
    expect(page.statusButtons()).toEqual(['Se reconnecter', DETAILS_LABEL])
    const view = page.statusView()
    expect(view?.textContent).toContain(READ_ERRORS.forbidden)
    expect(view?.textContent).toContain('Détail brut de Google')
    sameHeader(page, nodes)
    still(page)
  })

  it('Session expirée pendant la synchro: « Se reconnecter » in the line, the folder form leaves the view', async () => {
    const page = await mountedPage()
    const nodes = page.headerNodes()
    act(() => page.details().click())

    await page.syncFromView('auth-expired')

    expect(page.statusLine()).toBe('Ta session Google a expiré.')
    expect(page.statusButtons()).toEqual(['Se reconnecter', DETAILS_LABEL])
    expect(page.statusView()?.querySelector('form')).toBeNull()
    sameHeader(page, nodes)
    still(page)
  })

  it('Diagnostic ajouté puis corrigé: the line and the open view follow each refresh', async () => {
    const page = await mountedPage()
    const nodes = page.headerNodes()
    act(() => page.details().click())
    expect(page.statusView()?.textContent).toContain(NO_DIAGNOSTICS)

    await page.addHomonym()
    expect(await page.refresh()).toMatchObject({ status: 'ok' })
    expect(page.statusLine()).toBe('1 point à vérifier')
    expect(page.statusView()?.textContent).toContain('Fiches homonymes')
    sameHeader(page, nodes)

    await page.removeHomonym()
    expect(await page.refresh()).toMatchObject({ status: 'ok' })
    expect(page.statusLine()).toBe('Grimoire à jour')
    expect(page.statusView()?.textContent).toContain(NO_DIAGNOSTICS)
    sameHeader(page, nodes)
    still(page)
  })

  it('Vue ouverte: a refresh that changes the cards keeps it open', async () => {
    const page = await mountedPage()
    act(() => page.details().click())
    await page.editSheet()

    expect(await page.refresh()).toMatchObject({ status: 'ok' })

    expect(page.statusView()).not.toBeNull()
    still(page)
  })

  it('Signed out, sign-in error, then « Actualisation… »: the same three nodes all along', async () => {
    const page = await mountedPage({ signedIn: false })
    const nodes = page.headerNodes()
    expect(page.statusLine()).toBe('Tu lis la version gardée sur cet appareil.')
    expect(page.statusButtons()).toEqual(['Se connecter', DETAILS_LABEL])

    page.failSignIn(true)
    page.clickLine('Se connecter')
    await page.settleSyncs()
    expect(page.statusLine()).toBe('La connexion Google n’a pas abouti.')
    expect(page.statusButtons()).toEqual(['Se reconnecter', DETAILS_LABEL])
    sameHeader(page, nodes)

    page.failSignIn(false)
    page.clickLine('Se reconnecter')
    // The sign-in answers, then the sync starts: « Actualisation… » until it ends.
    await act(async () => {
      for (let round = 0; round < 3; round += 1) await Promise.resolve()
    })
    expect(page.statusLine()).toBe('Actualisation…')
    sameHeader(page, nodes)
    await page.settleSyncs()
    expect(page.statusLine()).toBe('Grimoire à jour')
    sameHeader(page, nodes)
    still(page)
  })

  it('Vue ouverte, puis Échap: back to the list, focus on « Détails »; Escape in the folder field stays there', async () => {
    const page = await mountedPage()
    const details = page.details()
    act(() => details.click())
    expect(page.statusView()).not.toBeNull()
    expect(document.activeElement).toBe(page.cardBack())

    const field = page.statusView()?.querySelector('input')
    if (!(field instanceof HTMLInputElement)) throw new Error('no folder field')
    field.focus()
    act(() => void field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(page.statusView()).not.toBeNull()
    expect(document.activeElement).toBe(field)

    page.cardBack()?.focus()
    act(() => void document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(page.statusView()).toBeNull()
    expect(document.activeElement).toBe(details)
    still(page)
  })

  it('Fiche ouverte depuis la lecture par-dessus la vue: closing it gives the focus back to the link', async () => {
    const page = await mountedPage()
    act(() => page.details().click())
    expect(page.statusView()).not.toBeNull()
    const link = [...page.column.querySelectorAll('button')].find((button) => button.textContent?.includes('Crypte oubliée'))
    if (!(link instanceof HTMLElement)) throw new Error('no link to the Crypte oubliée in the reading')
    act(() => link.click())
    expect(page.statusView()).toBeNull()

    act(() => page.cardBack()?.click())
    expect(document.activeElement).toBe(link)
    still(page)
  })

  it('Aucune préparation: form, errors and diagnostics in the reading column, the header empty', async () => {
    const { column, header } = await mount({
      prepare: async (vault) => {
        for (const path of PREPARATIONS) await rm(join(vault, path))
      },
    })

    expect(header.children).toHaveLength(0)
    expect(column.textContent).toContain(VAULT_STATUS_TITLE)
    expect(column.textContent).toContain(NO_PREPARATION)
    expect(column.querySelector('form')).not.toBeNull()
    expect(column.querySelector(`[aria-label="${BACK_TO_LIST_LABEL}"]`)).toBeNull()
  })
})

/** `useEntitySheet` alone: a card « a » kept open in an `<article>` until it closes, an opener, a field elsewhere. */
function SheetHarness({ cards }: { cards: ReadonlyMap<string, unknown> }) {
  const cardOf = useMemo(() => (key: string) => cards.get(key), [cards])
  const sheet = useEntitySheet(cardOf)
  return (
    <>
      <div ref={sheet.listRef}>
        <button type="button" onClick={(event) => sheet.open('a', event.currentTarget)}>
          Ouvrir
        </button>
      </div>
      <input aria-label="Ailleurs" />
      {/* As `PanelColumn`: the card is rendered from `cards`, so it leaves the DOM before the hook closes it. */}
      {sheet.sheet && cards.has(sheet.sheet.key) && (
        <article>
          <button type="button" ref={sheet.backRef} onClick={sheet.close}>
            ←
          </button>
        </article>
      )}
    </>
  )
}

function mountSheet() {
  const { container, root } = render(<SheetHarness cards={new Map([['a', {}]])} />)
  const setCards = (cards: ReadonlyMap<string, unknown>) => act(() => root.render(<SheetHarness cards={cards} />))
  const opener = container.querySelector<HTMLElement>('div > button')
  const field = container.querySelector<HTMLElement>('input')
  if (!opener || !field) throw new Error('no harness')
  return { opener, field, back: () => container.querySelector<HTMLElement>('article button'), setCards }
}

describe('SessionPage: the joins between stories (story 13)', () => {
  /** The session picker: its button and its list. */
  const pickerOf = (container: HTMLElement) => {
    const button = container.querySelector<HTMLElement>('[aria-haspopup="listbox"]')
    const list = container.querySelector<HTMLElement>('[role="listbox"]')
    if (!button || !list) throw new Error('no session picker')
    return { button, list }
  }
  const panelRow = (container: HTMLElement, name: string) =>
    [...container.querySelectorAll<HTMLElement>('aside button')].find((button) => button.textContent?.includes(name))

  it('Fermeture automatique, focus ailleurs: the card closes, the focus and the open picker stay', async () => {
    const page = await mountedPage()
    page.openCard('Rat géant')
    expect(page.cardBack()).not.toBeNull()
    const picker = pickerOf(page.container)
    act(() => picker.button.click())
    expect(document.activeElement).toBe(picker.list)

    await page.dropRatLink()
    expect(await page.refresh()).toMatchObject({ status: 'ok' })

    expect(page.cardBack()).toBeNull()
    expect(document.activeElement).toBe(picker.list)
    expect(picker.button.getAttribute('aria-expanded')).toBe('true')
    expect(picker.list.hidden).toBe(false)
  })

  it('Fermeture automatique, focus dans la fiche, ouvreur détaché: the focus is left alone', async () => {
    const page = await mountedPage()
    const row = panelRow(page.container, 'Rat géant')
    page.openCard('Rat géant')
    expect(document.activeElement).toBe(page.cardBack())

    await page.dropRatLink()
    expect(await page.refresh()).toMatchObject({ status: 'ok' })

    expect(page.cardBack()).toBeNull()
    // « Rat géant » left the session: its row, the opener, left the list with its card.
    expect(row?.isConnected).toBe(false)
    expect(document.activeElement).toBe(document.body)
  })

  it('Fermeture automatique, focus dans la fiche: the focus goes back to the opener', () => {
    const { opener, back, setCards } = mountSheet()
    act(() => opener.click())
    expect(document.activeElement).toBe(back())

    setCards(new Map())
    expect(back()).toBeNull()
    expect(document.activeElement).toBe(opener)
  })

  it('Fermeture automatique, focus perdu: the focus goes back to the opener', () => {
    const { opener, back, setCards } = mountSheet()
    act(() => opener.click())
    act(() => back()?.blur())
    expect(document.activeElement).toBe(document.body)

    setCards(new Map())
    expect(document.activeElement).toBe(opener)
  })

  it('Fermeture automatique, focus ailleurs: the focus stays where it is', () => {
    const { opener, field, back, setCards } = mountSheet()
    act(() => opener.click())
    act(() => field.focus())

    setCards(new Map())
    expect(back()).toBeNull()
    expect(document.activeElement).toBe(field)
  })

  it('Même numéro, autre aventure: the open card closes and the reading starts at its top', async () => {
    const page = await mountedPage()
    page.openCard('Grimm Forgeval')
    expect(page.cardBack()).not.toBeNull()

    await page.addOtherAdventure()
    expect(await page.refresh()).toMatchObject({ status: 'ok' })

    expect(page.column.textContent).toContain('Texte ailleurs.')
    expect(page.cardBack()).toBeNull()
    expect(page.scrolled().writes).toEqual([0])
  })
})
