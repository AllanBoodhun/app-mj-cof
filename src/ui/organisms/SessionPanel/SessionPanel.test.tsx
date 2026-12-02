import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ENTITY_KINDS, sessionEntities } from '../../../domain/entities'
import { buildVaultModel } from '../../../domain/vault'
import { SessionPanel } from './SessionPanel'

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

/** Each group of the markup: its heading and the names of its rows, in order. */
function groups(html: string) {
  return [...html.matchAll(/<section[^>]*><h2[^>]*>([^<]+)<\/h2>(.*?)<\/section>/g)].map(([, title, body]) => ({
    title,
    names: [...body.matchAll(/<span class="[^"]*name[^"]*">([^<]+)<\/span>/g)].map(([, name]) => name.replace(/&#x27;/g, "'")),
  }))
}

describe('SessionPanel on session 02 of the example vault', () => {
  const model = buildVaultModel(vaultFiles())
  const session = model.sessions.find((s) => s.number === 2)
  if (!session) throw new Error('session 02 missing from the example vault')
  const html = renderToStaticMarkup(<SessionPanel groups={sessionEntities(model, session).groups} />)

  it('shows each group in order, sorted, with the PJ, the PNJ, the places, the faction and the names without sheet', () => {
    expect(groups(html)).toEqual([
      { title: 'PJ', names: ['Héloïse Brume', 'Lysandre'] },
      { title: 'PNJ', names: ['Gardien de cendre', 'Grimm Forgeval', 'Mère Ortie'] },
      { title: 'Lieux', names: ['Combe-Grise', 'Crypte oubliée'] },
      { title: 'Factions', names: ['Veilleurs gris'] },
      { title: 'Aussi cités', names: ['Plan du cimetière', 'Rat géant', 'Val-Morne'] },
    ])
  })

  it('shows each summary: the sheet resume first, else the first line of the pnj callout', () => {
    const content = text(html)
    for (const summary of [
      'Prêtresse humaine, calme et têtue.',
      'Voleuse elfe, curieuse et habile de ses doigts.',
      "Mort-vivant qui protège l'autel de la crypte.",
      'Forgeron bourru de Combe-Grise qui a fabriqué une clé étrange.',
      'Herboriste de Combe-Grise, qui a soigné le groupe.',
      'Village de bord de lande, une auberge et une forge.',
      'Crypte oubliée derrière le cimetière de Combe-Grise.',
      'Ancien ordre qui surveillait la crypte.',
    ]) {
      expect(content).toContain(summary)
    }
    expect(content).not.toContain('Toujours debout derrière sa porte.')
  })

  it('never shows a rule, a session file, a PDF or a nested pnj', () => {
    expect(text(html)).not.toMatch(/Attaque surprise|Préparation|Carte de la lande|Aldric/)
  })

  it('makes each row a focusable button with a coloured avatar and its initial', () => {
    expect(html.match(/<button type="button"/g)).toHaveLength(11)
    expect(html).toMatch(/<span class="[^"]*avatar[^"]*npc[^"]*" aria-hidden="true">M<\/span>/)
  })
})

describe('SessionPanel without NPC', () => {
  it('says so in the PNJ group and hides the other empty groups', () => {
    const html = renderToStaticMarkup(<SessionPanel groups={ENTITY_KINDS.map((kind) => ({ kind, entities: [] }))} />)
    expect(groups(html)).toEqual([{ title: 'PNJ', names: [] }])
    expect(text(html)).toContain("Aucun PNJ dans cette séance… pour l'instant.")
  })
})
