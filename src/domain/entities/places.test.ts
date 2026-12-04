import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { adventureAppearances, entityCards, placeLinks } from '../entities'
import { buildVaultModel, type VaultFile } from '../vault'

const VAULT = fileURLToPath(new URL('../../../fixtures/vault-exemple', import.meta.url))
const exampleFiles = (): VaultFile[] =>
  readdirSync(VAULT, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const path = join(entry.parentPath, entry.name)
      return { path: relative(VAULT, path).split('\\').join('/'), text: readFileSync(path, 'utf8') }
    })

const A = 'Aventures/Port Ulysse'
const file = (path: string, text = ''): VaultFile => ({ path, text })
const prep = (folder: string, text: string) => file(`${A}/Séances/${folder}/Préparation.md`, text)
const report = (folder: string, text: string) => file(`${A}/Séances/${folder}/Compte-rendu.md`, text)
const npc = (name: string, text = '', props = '') => file(`${A}/Personnages/${name}.md`, `---\ntype: personnage\nrole: pnj\n${props}---\n# ${name}\n\n${text}\n`)
const place = (name: string, text = '') => file(`${A}/Lieux/${name}.md`, `---\ntype: lieu\n---\n# ${name}\n\n${text}\n`)

const BASE = [
  file(`${A}/Aventure.md`, '---\ntype: aventure\n---'),
  file(`${A}/Personnages/Héloïse Brume.md`, '---\ntype: personnage\nrole: pj\n---\n# Héloïse Brume\n'),
  place('Le Phare', 'Tour blanche sur la jetée.'),
  file('Grimoire/Le Phare.md', '---\ntype: regle\n---'),
]

function linksOf(files: VaultFile[]) {
  const model = buildVaultModel(files)
  return placeLinks(model, adventureAppearances(model))
}
const relations = (...files: VaultFile[]) => linksOf([...BASE, ...files])
const npcNames = (links: ReturnType<typeof relations>, key: string) => links.get(key)?.npcs.map((n) => n.name) ?? []
const sessionNumbers = (links: ReturnType<typeof relations>, key: string) => links.get(key)?.sessions.map((s) => s.number) ?? []

describe('placeLinks on the example vault (story 2.6)', () => {
  const links = linksOf(exampleFiles())

  it('PNJ lie le lieu (propriété): Combe-Grise, Grimm Forgeval, sessions 02 then 01 with their titles', () => {
    expect(links.get('combe-grise')).toEqual({
      npcs: [{ key: 'grimm forgeval', name: 'Grimm Forgeval' }],
      sessions: [
        { number: 2, title: 'La crypte' },
        { number: 1, title: "L'arrivée" },
      ],
    })
  })

  it('PNJ lie le lieu (corps): Crypte oubliée, Gardien de cendre and Grimm Forgeval, session 02', () => {
    expect(npcNames(links, 'crypte oubliee')).toEqual(['Gardien de cendre', 'Grimm Forgeval'])
    expect(sessionNumbers(links, 'crypte oubliee')).toEqual([2])
  })

  it('only places have relations', () => {
    expect([...links.keys()].sort()).toEqual(['combe-grise', 'crypte oubliee'])
  })

  it('cards: the place cards carry their relations, the others none', () => {
    const model = buildVaultModel(exampleFiles())
    const session = model.sessions[0]
    const appearances = adventureAppearances(model)
    const { cards } = entityCards(model, session, undefined, appearances, placeLinks(model, appearances))
    expect(cards.get('combe-grise')?.place).toEqual(links.get('combe-grise'))
    expect(cards.get('grimm forgeval')?.place).toBeUndefined()
  })
})

describe('placeLinks — rows of the matrix (story 2.6)', () => {
  it('Même scène: a scene that links the place and holds a `pnj` callout links them', () => {
    const links = relations(prep('01 - A', '# P\n## Le quai\nOn monte au [[Le Phare]].\n\n> [!pnj] Brom\n> Un marin.\n## Ailleurs\n> [!pnj] Tiss\n> Une voleuse.'))
    expect(npcNames(links, 'le phare')).toEqual(['Brom'])
    expect(sessionNumbers(links, 'le phare')).toEqual([1])
  })

  it('a `pnj` callout that links the place, in any session, links it', () => {
    const links = relations(prep('01 - A', '# P\n## S\n> [!pnj] Brom\n> Garde le [[Le Phare|phare]].'), prep('02 - B', '# P\n## S\nRien.'))
    expect(npcNames(links, 'le phare')).toEqual(['Brom'])
  })

  it('Fiche du lieu lie: « Habitants notables : [[X]] », X PNJ, is linked; sorted by name, each once', () => {
    const links = relations(
      place('Quai Nord', 'Habitants notables : [[Zéphine Cordelâche]], [[Ongmar]], [[Zéphine Cordelâche]].'),
      npc('Zéphine Cordelâche'),
      npc('Ongmar', 'Il vit au [[Quai Nord]].'),
    )
    expect(npcNames(links, 'quai nord')).toEqual(['Ongmar', 'Zéphine Cordelâche'])
  })

  it('the properties of a PNJ sheet link the place', () => {
    expect(npcNames(relations(npc('Brom', '', 'lieu: "[[Le Phare]]"\n')), 'le phare')).toEqual(['Brom'])
    expect(npcNames(relations(npc('Brom', '', 'statut: "gardien du [[Le Phare]]"\n')), 'le phare')).toEqual(['Brom'])
  })

  it('the `faction` property of a PNJ sheet links the place', () => {
    expect(npcNames(relations(npc('Brom', '', 'faction: "[[Le Phare]]"\n')), 'le phare')).toEqual(['Brom'])
  })

  it('a property of the place sheet links the PNJ', () => {
    const quai = file(`${A}/Lieux/Quai Nord.md`, '---\ntype: lieu\nstatut: "tenu par [[Brom]]"\n---\n# Quai Nord\n')
    expect(npcNames(relations(quai, npc('Brom')), 'quai nord')).toEqual(['Brom'])
  })

  it('PJ ou aussi cité: the same scene as a PJ or a name without sheet nor callout links nothing', () => {
    const links = relations(prep('01 - A', '# P\n## S\n[[Le Phare]] : [[Héloïse Brume]] y croise [[Quarnelle]].'))
    expect(npcNames(links, 'le phare')).toEqual([])
  })

  it('Lien exclu: a place named like a session file, a link into Grimoire, an attachment link nothing', () => {
    const links = relations(
      place('Compte-rendu'),
      place('Carte.png'),
      npc('Brom', 'Voir [[Compte-rendu]], [[Grimoire/Le Phare]] et [[Carte.png]].'),
    )
    expect(npcNames(links, 'le phare')).toEqual([])
    expect(npcNames(links, 'compte-rendu')).toEqual([])
    expect(npcNames(links, 'carte.png')).toEqual([])
    expect(links.has('carte.png')).toBe(true)
  })

  it('Lieu isolé: a place never linked has no PNJ and no session', () => {
    expect(relations(npc('Brom'), prep('01 - A', '# P\n## S\n> [!pnj] Brom\n> Rien.')).get('le phare')).toEqual({ npcs: [], sessions: [] })
  })

  it('Compte-rendu: a place linked only in a report counts the session, with no scene link', () => {
    const links = relations(prep('01 - A', '# P\n## S\nRien.'), report('01 - A', '# CR\nOn passe au [[Le Phare]].\n\n> [!pnj] Brom\n> Un marin.'))
    expect(sessionNumbers(links, 'le phare')).toEqual([1])
    expect(npcNames(links, 'le phare')).toEqual([])
  })

  it('sessions: the most recent first, each once, with its title', () => {
    const links = relations(
      prep('01 - Arrivée', '# P\n## S\n[[Le Phare]].'),
      prep('02 - Rien', '# P\n## S\nRien.'),
      prep('03 - Retour', '# P\n## S\n[[Le Phare]] et [[Le Phare]].'),
      report('03 - Retour', '# CR\n[[Le Phare]].'),
    )
    expect(relations().get('le phare')?.sessions).toEqual([])
    expect(links.get('le phare')?.sessions).toEqual([
      { number: 3, title: 'Retour' },
      { number: 1, title: 'Arrivée' },
    ])
  })

  it('Rafraîchissement: a PNJ → place link added is there in the next build', () => {
    expect(npcNames(relations(npc('Brom', 'Un marin.')), 'le phare')).toEqual([])
    expect(npcNames(relations(npc('Brom', 'Un marin du [[Le Phare]].')), 'le phare')).toEqual(['Brom'])
  })
})
