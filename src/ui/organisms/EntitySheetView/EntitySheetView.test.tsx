import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { adventureAppearances, entityCards } from '../../../domain/entities'
import { buildVaultModel } from '../../../domain/vault'
import { EntityLinksContext } from '../../entityLinks'
import { BlockList } from '../BlockList'
import { EntitySheetView } from './EntitySheetView'

const VAULT = fileURLToPath(new URL('../../../../fixtures/vault-exemple', import.meta.url))

function vaultFiles() {
  return readdirSync(VAULT, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const path = join(entry.parentPath, entry.name)
      return { path: relative(VAULT, path).split('\\').join('/'), text: readFileSync(path, 'utf8') }
    })
}

/** Text content of the markup, entities decoded. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
}

const model = buildVaultModel(vaultFiles())
const session = model.sessions.find((s) => s.number === 2)
if (!session) throw new Error('session 02 missing from the example vault')
const { cards, resolve } = entityCards(model, session)

function render(key: string): string {
  const card = cards.get(key)
  if (!card) throw new Error(`no card for ${key}`)
  return renderToStaticMarkup(
    <EntityLinksContext value={{ resolve, open: () => undefined }}>
      <EntitySheetView card={card} onClose={() => undefined} renderBlocks={(blocks) => <BlockList blocks={blocks} />} />
    </EntityLinksContext>,
  )
}

describe('EntitySheetView on the example vault', () => {
  it('shows a sheet: « ← », avatar and name, summary, statut/faction/lieu, then its body without title nor comment', () => {
    const html = render('grimm forgeval')
    const content = text(html)
    expect(html).toMatch(/^<article[^>]*><button type="button"[^>]*aria-label="Revenir à la liste du panneau"[^>]*>←<\/button>/)
    expect(html).toMatch(/<span class="[^"]*avatar[^"]*npc[^"]*" aria-hidden="true">G<\/span><h2[^>]*>Grimm Forgeval<\/h2>/)
    expect(content).toContain('Forgeron bourru de Combe-Grise qui a fabriqué une clé étrange.')
    expect(content).toMatch(/Statut vivant Faction Veilleurs gris Lieu Combe-Grise/)
    expect(content).toMatch(/Il tient la forge de Combe-Grise depuis trente ans\..*Ce qu'il sait.*Secrets/)
    expect(html).toMatch(/<h3[^>]*>Ce qu(&#x27;|')il sait<\/h3>/)
    expect(html).toContain('data-kind="secret"')
    expect(content).not.toContain('Note du MJ')
    expect(html.match(/<h2/g)).toHaveLength(1)
  })

  it('makes the links of the sheet and of its properties buttons that open another card', () => {
    const html = render('grimm forgeval')
    for (const target of ['Veilleurs gris', 'Combe-Grise', 'Crypte oubliée', 'Gardien de cendre']) {
      expect(html).toMatch(new RegExp(`<button type="button"[^>]*data-target="${target}"`))
    }
  })

  it('shows the content of a pnj callout without sheet', () => {
    const content = text(render('mere ortie'))
    expect(content).toContain('Mère Ortie')
    expect(content).toContain('Herboriste de Combe-Grise, qui a soigné le groupe.')
    expect(content).not.toContain('Pas encore de fiche')
  })

  it('shows a minimal card for a name without sheet: name, « Pas encore de fiche », the scenes that cite it', () => {
    const content = text(render('rat geant'))
    expect(content).toContain('Rat géant')
    expect(content).toContain('Pas encore de fiche')
    expect(content).toContain('Cité dans Le cimetière sous la lune')
  })

  it('shows « Cité dans » for a pnj callout without sheet nor content', () => {
    const card = { key: 'brom', name: 'Brom', kind: 'npc' as const, hasSheet: false, meta: [], blocks: [], sceneTitles: ['Le quai'] }
    const content = text(
      renderToStaticMarkup(<EntitySheetView card={card} onClose={() => undefined} renderBlocks={() => null} />),
    )
    expect(content).toContain('Pas encore de fiche')
    expect(content).toContain('Cité dans Le quai')
  })

  it('opens a sheet of the adventure that the session does not cite', () => {
    const model2 = buildVaultModel(vaultFiles())
    const first = model2.sessions.find((s) => s.number === 1)
    expect(first && entityCards(model2, first).cards.get('veilleurs gris')?.hasSheet).toBe(true)
  })
})

describe('EntitySheetView: origin and excerpt (story 2.5)', () => {
  const first = model.sessions.find((s) => s.number === 1)
  if (!first) throw new Error('session 01 missing from the example vault')
  const all = entityCards(model, first, undefined, adventureAppearances(model)).cards

  it('a name of another session: its callout, « Apparaît dans », its session, file and excerpt', () => {
    const card = all.get('mere ortie')
    if (!card) throw new Error('no card for Mère Ortie')
    const html = renderToStaticMarkup(<EntitySheetView card={card} onClose={() => undefined} renderBlocks={(blocks) => <BlockList blocks={blocks} />} />)
    const content = text(html)
    expect(content).toContain('Mère Ortie')
    expect(content).toContain('Apparaît dans Séance 02 · La crypte — compte-rendu Herboriste de Combe-Grise, qui a soigné le groupe.')
    expect(content).not.toContain('Pas encore de fiche')
  })

  it('a sheet is its own origin: no « Apparaît dans »', () => {
    const card = all.get('grimm forgeval')
    if (!card) throw new Error('no card for Grimm Forgeval')
    const content = text(renderToStaticMarkup(<EntitySheetView card={card} onClose={() => undefined} renderBlocks={() => null} />))
    expect(content).not.toContain('Apparaît dans')
  })
})
