import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { entityCards } from '../../../domain/entities'
import { analyzePreparation } from '../../../domain/preparation'
import { buildVaultModel } from '../../../domain/vault'
import { EntityLinksContext, type EntityLinks } from '../../entityLinks'
import { BlockList } from '../BlockList'
import { SessionOutline } from '../SessionOutline'
import { ReadingColumn } from './ReadingColumn'

const SESSION_02 = new URL(
  "../../../../fixtures/vault-exemple/Aventures/La Crypte d'Essai/Séances/02 - La crypte/Préparation.md",
  import.meta.url,
)

const VAULT = fileURLToPath(new URL('../../../../fixtures/vault-exemple', import.meta.url))

/** Links of session 02 of the example vault, as the page gives them. */
function session02Links(): EntityLinks {
  const files = readdirSync(VAULT, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const path = join(entry.parentPath, entry.name)
      return { path: relative(VAULT, path).split('\\').join('/'), text: readFileSync(path, 'utf8') }
    })
  const model = buildVaultModel(files)
  const session = model.sessions.find((s) => s.number === 2)
  if (!session) throw new Error('session 02 missing from the example vault')
  return { resolve: entityCards(model, session).resolve, open: () => undefined }
}

function renderReading(markdown: string, links: EntityLinks | null = null): string {
  const { preparation } = analyzePreparation(markdown)
  return renderToStaticMarkup(
    <EntityLinksContext value={links}>
      <ReadingColumn preparation={preparation} renderBlocks={(blocks) => <BlockList blocks={blocks} />} />
    </EntityLinksContext>,
  )
}

function renderOutline(markdown: string): string {
  const { preparation } = analyzePreparation(markdown)
  return renderToStaticMarkup(
    <SessionOutline heading="Séance 02" parts={preparation.parts} onSelectScene={() => undefined} />,
  )
}

/** Each callout of the markup, in reading order: its kind, whether it is open, and its badge. */
function callouts(html: string) {
  const pattern = /data-kind="([^"]+)"><button[^>]*aria-expanded="(true|false)"[^>]*><span[^>]*>([^<]+)<\/span>/g
  return [...html.matchAll(pattern)].map(([, kind, open, badge]) => ({ kind, open: open === 'true', badge }))
}

/** Text content of the markup, entities decoded, for wording checks. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
}

describe('ReadingColumn on session 02 of the example vault', () => {
  const html = renderReading(readFileSync(SESSION_02, 'utf8'), session02Links())
  const content = text(html)

  it('shows the alias of each aliased link and never its hidden target', () => {
    expect(content).toContain('rats géants')
    expect(content).toContain('notre village')
    expect(content).not.toContain('Rat géant')
    expect(content).not.toContain('Combe-Grise')
  })

  it('shows links that open a card by their target, embeds included, as focusable buttons', () => {
    for (const target of ['Crypte oubliée', 'Veilleurs gris', 'Plan du cimetière']) {
      expect(html).toMatch(new RegExp(`<button type="button"[^>]*>${target}</button>`))
    }
    expect(html).toMatch(/<button type="button"[^>]*data-target="Combe-Grise"[^>]*>notre village<\/button>/)
  })

  it('keeps a link to a rule as plain text, without a button', () => {
    expect(html).toContain('<span data-target="Attaque surprise">Attaque surprise</span>')
    expect(html).not.toMatch(/<button[^>]*>Attaque surprise</)
  })

  it('keeps every link as plain text outside a session', () => {
    const alone = renderReading(readFileSync(SESSION_02, 'utf8'))
    expect(alone).not.toMatch(/<button[^>]*data-target=/)
    expect(text(alone)).toContain('Crypte oubliée')
  })

  it('gives each callout its badge and its default state, the Obsidian sign included', () => {
    expect(callouts(html)).toEqual([
      { kind: 'lire', open: true, badge: 'À LIRE' },
      { kind: 'rencontres', open: false, badge: 'RENCONTRES' },
      { kind: 'regle', open: true, badge: 'RÈGLE' },
      { kind: 'hors-source', open: false, badge: 'HORS SOURCE' },
      { kind: 'secret', open: false, badge: 'SECRET MJ' },
      { kind: 'pnj', open: false, badge: 'PNJ' },
      { kind: 'pnj', open: false, badge: 'PNJ' },
      { kind: 'stats', open: false, badge: 'STATS' },
    ])
  })

  it('keeps the body of a folded callout in the page, hidden', () => {
    expect(html).toMatch(/aria-expanded="false"[\s\S]*?hidden=""[\s\S]*?Le gardien s(&#x27;|')appelle en réalité Aldric/)
  })

  it('renders the table, the scenes and the sub-section, with one anchor per scene', () => {
    expect(html).toContain('<table')
    expect(html).toMatch(/<th[^>]*>d6<\/th>/)
    expect(html).toMatch(/data-scene="1"[\s\S]*Le cimetière sous la lune/)
    expect(html).toMatch(/data-scene="3"[\s\S]*La salle du gardien/)
    expect(html).toMatch(/<h3[^>]*>Si le groupe fuit<\/h3>/)
  })

  it('never shows HTML from the vault, unsafe links nor remote images', () => {
    expect(html).not.toContain('Bloc HTML')
    expect(html).not.toContain('<span>du HTML')
    expect(html).not.toContain('javascript:')
    expect(html).not.toContain('<img')
    expect(html).toContain('href="https://example.org"')
    expect(html).toContain('href="mailto:mj@example.org"')
  })
})

describe('ReadingColumn on edge cases', () => {
  const markdown = [
    'Texte du préambule.',
    '',
    '## Scène orpheline',
    '',
    '> [!lire]- Replié malgré tout',
    '> Ne pas lire tout de suite.',
    '',
    '> [!pnj]+ Ouvert malgré tout',
    '> Une PNJ bavarde.',
    '',
    '> [!astuce] Conseil',
    '> Penser aux [[Cible|alias]].',
    '',
    '# Partie nommée',
    '',
    '## Seconde scène',
    '',
    '> [!rencontres] Sans signe',
    '> | d6 | Rencontre |',
    '> |----|-----------|',
    '> | 1 | Rien |',
    '',
    '> [!regle] Sans signe',
    '> Une règle.',
  ].join('\n')
  const html = renderReading(markdown)

  it('puts the preamble first and keeps the implicit part', () => {
    const content = text(html)
    expect(content.indexOf('Texte du préambule.')).toBeLessThan(content.indexOf('(sans partie)'))
    expect(content).toContain('Scène 1')
    expect(content).toContain('Scène 2')
  })

  it("applies Obsidian's - and +, opens encounters, rules and generic callouts without a sign, the generic one with its neutral badge", () => {
    expect(callouts(html)).toEqual([
      { kind: 'lire', open: false, badge: 'À LIRE' },
      { kind: 'pnj', open: true, badge: 'PNJ' },
      { kind: 'generique', open: true, badge: 'ASTUCE' },
      { kind: 'rencontres', open: true, badge: 'RENCONTRES' },
      { kind: 'regle', open: true, badge: 'RÈGLE' },
    ])
  })

  it('lists the implicit part and its scenes in the outline, scenes as buttons', () => {
    const outline = renderOutline(markdown)
    expect(outline).toContain('(sans partie)')
    expect(outline).toContain('Partie nommée')
    expect(outline.match(/<button type="button"/g)).toHaveLength(2)
  })
})

describe('ReadingColumn and SessionOutline numbering', () => {
  it('numbers the scenes the same way in the outline and in the reading', () => {
    const { preparation } = analyzePreparation('## A\n\n# P\n\n## B\n\n## C\n\n# Q\n\n## D\n')
    const reading = renderToStaticMarkup(
      <ReadingColumn preparation={preparation} renderBlocks={(blocks) => <BlockList blocks={blocks} />} />,
    )
    const outline = renderToStaticMarkup(
      <SessionOutline heading="S" parts={preparation.parts} onSelectScene={() => undefined} />,
    )
    const fromReading = [...reading.matchAll(/data-scene="(\d+)"/g)].map(([, n]) => Number(n))
    const fromOutline = [...outline.matchAll(/<button[^>]*><span[^>]*>(\d+)<\/span>/g)].map(([, n]) => Number(n))
    expect(preparation.parts.flatMap((part) => part.scenes.map((scene) => scene.number))).toEqual([1, 2, 3, 4])
    expect(fromReading).toEqual([1, 2, 3, 4])
    expect(fromOutline).toEqual(fromReading)
  })
})
