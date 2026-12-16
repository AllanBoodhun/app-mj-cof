// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { NameHit, NoteHit, RuleHit, SearchHit, SessionHit } from '../../../app/session'
import type { EntityKind } from '../../../domain/entities'
import { HOUSE_RULE_LABEL, NO_RULE_SOURCE_LABEL, NO_SEARCH_RESULT, NOTE_GROUP_LABEL, SEARCH_LABEL } from '../../labels'
import { SearchBar } from './SearchBar'
import { searchKeyAction } from './searchKeys'

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

let root: Root | null = null
afterEach(() => {
  if (root) act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const HITS: NameHit[] = [
  { key: 'grimm forgeval', name: 'Grimm Forgeval', kind: 'npc' },
  { key: 'grisaille', name: 'Grisaille', kind: 'place' },
  { key: 'val-morne', name: 'Val-Morne', kind: 'mentioned' },
]
/** A stand-in for the application's search: names with a word starting with the query. */
const fakeSearch = (query: string) => {
  const q = query.trim().toLowerCase()
  return q ? HITS.filter((hit) => hit.name.toLowerCase().split(/[\s-]+/).some((word) => word.startsWith(q))) : []
}

function mountBar() {
  const outside = document.createElement('button')
  outside.textContent = 'dehors'
  document.body.append(outside)
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const onChoose = vi.fn<(key: string) => void>()
  const onClose = vi.fn<() => void>()
  const render = (search: (query: string) => NameHit[]) =>
    act(() => root?.render(<SearchBar search={search} onChoose={onChoose} onClose={onClose} />))
  render(fakeSearch)
  const input = container.querySelector('input')
  if (!input) throw new Error('no search field')
  const type = (value: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  const press = (key: string) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    act(() => void input.dispatchEvent(event))
    return event
  }
  const options = () => [...container.querySelectorAll<HTMLElement>('[role="option"]')]
  const activeOption = () => {
    const id = input.getAttribute('aria-activedescendant')
    return id ? (document.getElementById(id)?.textContent ?? null) : null
  }
  const message = () => container.querySelector('[role="status"]')?.textContent ?? null
  /** Titles of the groups of results, in display order. */
  const groupTitles = () =>
    [...container.querySelectorAll('[role="group"]')].map((group) => document.getElementById(group.getAttribute('aria-labelledby') ?? '')?.textContent)
  return { container, input, outside, onChoose, onClose, render, type, press, options, activeOption, message, groupTitles }
}

describe('SearchBar (story 2.4)', () => {
  it('is a modal dialog with the focus in its field', () => {
    const bar = mountBar()
    const dialog = bar.container.querySelector('[role="dialog"]')
    expect(dialog?.getAttribute('aria-modal')).toBe('true')
    expect(dialog?.getAttribute('aria-label')).toBe(SEARCH_LABEL)
    expect(bar.input.getAttribute('role')).toBe('combobox')
    expect(document.activeElement).toBe(bar.input)
  })

  it('Saisie vide ou espaces: no list, no message', () => {
    const bar = mountBar()
    expect(bar.options()).toHaveLength(0)
    expect(bar.message()).toBeNull()
    bar.type('  ')
    expect(bar.options()).toHaveLength(0)
    expect(bar.message()).toBeNull()
    expect(bar.input.getAttribute('aria-expanded')).toBe('false')
  })

  it('shows each result with its name under the title of its group, the first one active', () => {
    const bar = mountBar()
    bar.type('gri')
    expect(bar.options().map((option) => option.textContent)).toEqual(['GGrimm Forgeval', 'GGrisaille'])
    expect(bar.groupTitles()).toEqual(['PNJ', 'Lieux'])
    expect(bar.activeOption()).toContain('Grimm Forgeval')
    expect(bar.input.getAttribute('aria-expanded')).toBe('true')
    bar.type('val')
    expect(bar.options().map((option) => option.textContent)).toEqual(['VVal-Morne'])
    expect(bar.groupTitles()).toEqual(['Aussi cités'])
  })

  it('arrows, Home and End move; Enter chooses the active result', () => {
    const bar = mountBar()
    bar.type('gri')
    expect(bar.press('ArrowDown').defaultPrevented).toBe(true)
    expect(bar.activeOption()).toContain('Grisaille')
    bar.press('ArrowDown')
    expect(bar.activeOption()).toContain('Grisaille')
    bar.press('Home')
    expect(bar.activeOption()).toContain('Grimm')
    bar.press('End')
    expect(bar.activeOption()).toContain('Grisaille')
    bar.press('ArrowUp')
    expect(bar.activeOption()).toContain('Grimm')
    bar.press('Enter')
    expect(bar.onChoose).toHaveBeenCalledWith('grimm forgeval')
  })

  it('a new search (a refresh) makes the first result active again', () => {
    const bar = mountBar()
    bar.type('gri')
    bar.press('ArrowDown')
    expect(bar.activeOption()).toContain('Grisaille')
    // The same group for both, in the other order: the first one shown is Grisaille.
    bar.render((query) => fakeSearch(query).reverse().map((hit) => ({ ...hit, kind: 'npc' as const })))
    expect(bar.activeOption()).toContain('Grisaille')
    expect(bar.options()[0]?.getAttribute('aria-selected')).toBe('true')
    bar.press('Enter')
    expect(bar.onChoose).toHaveBeenCalledWith('grisaille')
  })

  it('a click on a result chooses it, and keeps the focus in the field until then', () => {
    const bar = mountBar()
    bar.type('gri')
    const second = bar.options()[1]
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    act(() => void second?.dispatchEvent(down))
    expect(down.defaultPrevented).toBe(true)
    expect(bar.onClose).not.toHaveBeenCalled()
    act(() => second?.click())
    expect(bar.onChoose).toHaveBeenCalledWith('grisaille')
  })

  it('Aucun nom: the message of the game, the text typed stays', () => {
    const bar = mountBar()
    bar.type('xyzzy')
    expect(bar.message()).toBe(NO_SEARCH_RESULT)
    expect(bar.input.value).toBe('xyzzy')
    expect(bar.options()).toHaveLength(0)
    expect(bar.press('Enter').defaultPrevented).toBe(false)
    expect(bar.onChoose).not.toHaveBeenCalled()
  })

  it('Escape closes and goes no further: the card open in the panel stays', () => {
    const bar = mountBar()
    const heard = vi.fn()
    document.addEventListener('keydown', heard)
    const escape = bar.press('Escape')
    document.removeEventListener('keydown', heard)
    expect(escape.defaultPrevented).toBe(true)
    expect(bar.onClose).toHaveBeenCalledTimes(1)
    expect(heard).not.toHaveBeenCalled()
  })

  it('Tab keeps the focus in the field', () => {
    const bar = mountBar()
    expect(bar.press('Tab').defaultPrevented).toBe(true)
    expect(bar.onClose).not.toHaveBeenCalled()
  })

  it('a click outside the bar closes it', () => {
    const bar = mountBar()
    act(() => void bar.input.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    expect(bar.onClose).not.toHaveBeenCalled()
    act(() => void bar.outside.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    expect(bar.onClose).toHaveBeenCalledTimes(1)
  })
})

describe('SearchBar: groups, origin and excerpt (story 2.5)', () => {
  const ORIGIN = { type: 'session', sessionNumber: 2, sessionTitle: 'La crypte', file: 'report', otherSessions: 2 } as const
  /** In the display order the application gives: by kind, the score within each kind. */
  const RANKED: NameHit[] = [
    { key: 'orin', name: 'Orin', kind: 'pc', origin: { type: 'sheet', excerpt: [{ text: 'Nain.' }] } },
    { key: 'oriane', name: 'Oriane', kind: 'pc', origin: { type: 'sheet', excerpt: [] } },
    { key: 'ortie', name: 'Mère Ortie', kind: 'npc', origin: { ...ORIGIN, excerpt: [{ text: 'Herboriste de ' }, { text: 'Combe', name: true }, { text: '.' }] } },
    { key: 'orbe', name: 'Orbe', kind: 'npc' },
    { key: 'orage', name: 'Orage', kind: 'mentioned', origin: { ...ORIGIN, otherSessions: 0, file: 'preparation', excerpt: [] } },
  ]

  it('groups the results by kind (PJ, PNJ, Aussi cités), the score orders each group, the first shown is active', () => {
    const bar = mountBar()
    bar.render(() => RANKED)
    bar.type('or')
    expect(bar.groupTitles()).toEqual(['PJ', 'PNJ', 'Aussi cités'])
    expect(bar.options().map((option) => option.querySelector('span span')?.textContent)).toEqual(['Orin', 'Oriane', 'Mère Ortie', 'Orbe', 'Orage'])
    expect(bar.activeOption()).toContain('Orin')
    expect(bar.options()[0]?.getAttribute('aria-selected')).toBe('true')
    expect(bar.options().filter((option) => option.getAttribute('aria-selected') === 'true')).toHaveLength(1)
  })

  it('ArrowDown from the last PJ makes the first PNJ active; End reaches the last group; Enter opens it', () => {
    const bar = mountBar()
    bar.render(() => RANKED)
    bar.type('or')
    bar.press('ArrowDown')
    expect(bar.activeOption()).toContain('Oriane')
    bar.press('ArrowDown')
    expect(bar.activeOption()).toContain('Mère Ortie')
    bar.press('ArrowUp')
    expect(bar.activeOption()).toContain('Oriane')
    bar.press('End')
    expect(bar.activeOption()).toContain('Orage')
    bar.press('Enter')
    expect(bar.onChoose).toHaveBeenCalledWith('orage')
  })

  it('shows the origin and the excerpt, the name marked; the origin alone when the excerpt is empty', () => {
    const bar = mountBar()
    bar.render(() => RANKED)
    bar.type('or')
    const [orin, oriane, ortie, orbe, orage] = bar.options()
    expect(ortie?.textContent).toBe('MMère OrtieSéance 02 · La crypte — compte-rendu · +2 séancesHerboriste de Combe.')
    expect(ortie?.querySelector('mark')?.textContent).toBe('Combe')
    expect(orin?.textContent).toBe('OOrinFicheNain.')
    expect(oriane?.textContent).toBe('OOrianeFiche')
    expect(orage?.textContent).toBe('OOrageSéance 02 · La crypte — préparation')
    expect(orbe?.textContent).toBe('OOrbe')
  })
})

describe('SearchBar: the PNJ and sessions of a place (story 2.6)', () => {
  const npcs = ['Zéphine Cordelâche', 'Henri-Thierry', 'Ongmar', 'Brom', 'Tiss'].map((name) => ({ key: name.toLowerCase(), name }))
  const sessions = [
    { number: 5, title: 'Main tendue à Port Ulysse' },
    { number: 3, title: 'Le quai' },
  ]
  const SHEET = { type: 'sheet' as const, excerpt: [{ text: 'Taverne.' }] }
  const PLACES: NameHit[] = [
    { key: 'chat pito', name: 'Chat Pito', kind: 'place', origin: SHEET, place: { npcs, sessions } },
    { key: 'chapelle', name: 'Chapelle', kind: 'place', origin: SHEET, place: { npcs: [npcs[0]], sessions: [] } },
    { key: 'chai', name: 'Chai', kind: 'place', origin: SHEET, place: { npcs: [], sessions: [sessions[0]] } },
    { key: 'chaume', name: 'Chaume', kind: 'place', origin: SHEET, place: { npcs: [], sessions: [] } },
  ]

  it('after the origin and the excerpt: three names, « +N », then the sessions on two digits; only what is not empty', () => {
    const bar = mountBar()
    bar.render(() => PLACES)
    bar.type('ch')
    const [pito, chapelle, chai, chaume] = bar.options()
    expect(pito?.textContent).toBe('CChat PitoFicheTaverne.' + 'Zéphine Cordelâche, Henri-Thierry, Ongmar +2 · Séances 05, 03')
    expect(chapelle?.textContent).toBe('CChapelleFicheTaverne.' + 'Zéphine Cordelâche')
    expect(chai?.textContent).toBe('CChaiFicheTaverne.' + 'Séances 05')
    expect(chaume?.textContent).toBe('CChaumeFicheTaverne.')
  })
})

describe('SearchBar: « séance N » finds the sessions (story 2.7)', () => {
  const group = (kind: EntityKind, ...names: string[]) => ({ kind, entities: names.map((name) => ({ key: name.toLowerCase(), name, kind, sceneKeys: [] })) })
  const session = (number: number, title: string, groups: SessionHit['groups']): SessionHit => ({ kind: 'session', key: `\u0000session/${number} - ${title}`, number, title, groups })
  const HITS: SearchHit[] = [
    { key: 'val-morne', name: 'Val-Morne', kind: 'mentioned' },
    session(5, 'Main tendue', [
      group('npc', 'Arthor Balmen', 'Ernopold', 'Zéphine', 'Brom', 'Tiss'),
      group('place', 'Port Ulysse'),
      group('faction', 'Veilleurs gris'),
      group('mentioned', 'Rat géant'),
    ]),
    session(5, 'Calme', []),
    session(5, 'Lieux seuls', [group('place', 'Le Phare'), group('faction', 'Veilleurs gris')]),
  ]

  function mountSessions() {
    const bar = mountBar()
    act(() => root?.render(<SearchBar search={(query) => (query.trim() ? HITS : [])} onChoose={bar.onChoose} onClose={bar.onClose} />))
    bar.type('séance 5')
    return bar
  }

  it('groups the sessions under « Séances », after « Aussi cités », in the order given', () => {
    const bar = mountSessions()
    expect(bar.groupTitles()).toEqual(['Aussi cités', 'Séances'])
    expect(bar.options().map((option) => option.querySelector('span span')?.textContent)).toEqual([
      'Val-Morne',
      'Séance 05 · Main tendue',
      'Séance 05 · Calme',
      'Séance 05 · Lieux seuls',
    ])
  })

  it('a line: the session name, then PNJ, Lieux and Aussi cités, three names each then « +N », no faction; the name alone when empty', () => {
    const [, main, calm, places] = mountSessions().options()
    expect(main?.textContent).toBe('Séance 05 · Main tendue' + 'Arthor Balmen, Ernopold, Zéphine +2 · Port Ulysse · Rat géant')
    expect(calm?.textContent).toBe('Séance 05 · Calme')
    expect(places?.textContent).toBe('Séance 05 · Lieux seuls' + 'Le Phare')
  })

  it('Enter on a session chooses its key', () => {
    const bar = mountSessions()
    bar.press('ArrowDown')
    bar.press('Enter')
    expect(bar.onChoose).toHaveBeenCalledWith('\u0000session/5 - Main tendue')
  })
})

describe('SearchBar: the rules of the grimoire (story 2.9)', () => {
  const rule = (name: string, exact: boolean, source?: string, excerpt = ''): RuleHit => ({
    kind: 'rule',
    key: `\u0000regle/${name.toLowerCase()}`,
    name,
    ...(source ? { source } : {}),
    excerpt,
    exact,
  })
  const NAME: SearchHit = { key: 'repose-tete', name: 'Repose-Tête', kind: 'mentioned' }
  const SESSION: SessionHit = { kind: 'session', key: '\u0000session/5 - Calme', number: 5, title: 'Calme', groups: [] }

  function mountWith(hits: SearchHit[]) {
    const bar = mountBar()
    act(() => root?.render(<SearchBar search={(query) => (query.trim() ? hits : [])} onChoose={bar.onChoose} onClose={bar.onClose} />))
    bar.type('repos')
    return bar
  }
  const names = (bar: ReturnType<typeof mountBar>) => bar.options().map((option) => option.querySelector('span span')?.textContent)

  it('Titre exact: « Règles » first, its first rule active; Enter chooses it', () => {
    const bar = mountWith([rule('Repos', true, 'COF p. 220-222', 'Récupération rapide'), NAME, SESSION])
    expect(bar.groupTitles()).toEqual(['Règles', 'Aussi cités', 'Séances'])
    expect(names(bar)).toEqual(['Repos', 'Repose-Tête', 'Séance 05 · Calme'])
    expect(bar.activeOption()).toBe('Repos' + 'COF p. 220-222' + 'Récupération rapide')
    bar.press('Enter')
    expect(bar.onChoose).toHaveBeenCalledWith('\u0000regle/repos')
  })

  it('Début de mot: « Règles » last, after « Séances »; the first name stays active', () => {
    const bar = mountWith([NAME, SESSION, rule('Repos', false, 'COF p. 220-222')])
    expect(bar.groupTitles()).toEqual(['Aussi cités', 'Séances', 'Règles'])
    expect(bar.activeOption()).toContain('Repose-Tête')
  })

  it('a line: the title, the source (« Règle maison », « Source non indiquée »), then the first line when there is one', () => {
    const bar = mountWith([rule('Attaque surprise', true, 'maison', 'Un personnage surpris…'), rule('Mana', true), rule('Repos', false, 'COF p. 221')])
    expect(bar.options().map((option) => option.textContent)).toEqual([
      'Attaque surprise' + HOUSE_RULE_LABEL + 'Un personnage surpris…',
      'Mana' + NO_RULE_SOURCE_LABEL,
      'Repos' + 'COF p. 221',
    ])
  })
})

describe('SearchBar: the notes of the journals (story 3.7)', () => {
  const note = (number: number, time: string, scene: string, text: string): NoteHit => ({
    kind: 'note',
    key: `\u0000note/${number}/${time}`,
    number,
    title: 'La crypte',
    time,
    scene,
    text,
  })
  const LONG = 'Le groupe fuit par le couloir nord, barricade la porte avec un banc, puis remonte vers la chapelle en ruine.'
  const NAME: SearchHit = { key: 'val-morne', name: 'Val-Morne', kind: 'mentioned' }
  const SESSION: SessionHit = { kind: 'session', key: '\u0000session/2 - La crypte', number: 2, title: 'La crypte', groups: [] }
  const RULE: RuleHit = { kind: 'rule', key: '\u0000regle/fuite', name: 'Fuite', excerpt: '', exact: false }

  function mountWith(hits: SearchHit[]) {
    const bar = mountBar()
    act(() => root?.render(<SearchBar search={(query) => (query.trim() ? hits : [])} onChoose={bar.onChoose} onClose={bar.onClose} />))
    bar.type('fui')
    return bar
  }

  it('groups the notes under « Notes », after « Séances » and before « Règles », in the order given', () => {
    const bar = mountWith([NAME, SESSION, note(3, '20:00', 'Le pont', 'Ils fuient.'), note(2, '21:58', 'La salle du gardien', 'Le groupe fuit.'), RULE])
    expect(bar.groupTitles()).toEqual(['Aussi cités', 'Séances', NOTE_GROUP_LABEL, 'Règles'])
    expect(bar.options().slice(2, 4).map((option) => option.textContent)).toEqual([
      'Séance 03 · 20:00 · Le pont' + 'Ils fuient.',
      'Séance 02 · 21:58 · La salle du gardien' + 'Le groupe fuit.',
    ])
  })

  it('a line: the session, time and scene, then the first 80 characters of the text and « … »', () => {
    const [option] = mountWith([note(2, '21:58', '(hors scène)', LONG)]).options()
    expect(option.firstElementChild?.firstElementChild?.textContent).toBe('Séance 02 · 21:58 · (hors scène)')
    expect(option.firstElementChild?.lastElementChild?.textContent).toBe(`${[...LONG].slice(0, 80).join('').trimEnd()}…`)
  })

  it('Enter on a note chooses its key', () => {
    const bar = mountWith([note(2, '21:58', 'La salle du gardien', 'Le groupe fuit.')])
    bar.press('Enter')
    expect(bar.onChoose).toHaveBeenCalledWith('\u0000note/2/21:58')
  })
})

describe('searchKeyAction', () => {
  it('without results, only Escape and Tab act', () => {
    expect(searchKeyAction('ArrowDown', -1, 0)).toEqual({ type: 'none' })
    expect(searchKeyAction('Enter', -1, 0)).toEqual({ type: 'none' })
    expect(searchKeyAction('Escape', -1, 0)).toEqual({ type: 'close' })
    expect(searchKeyAction('Tab', -1, 0)).toEqual({ type: 'stay' })
  })

  it('moves within the results and chooses the active one', () => {
    expect(searchKeyAction('ArrowDown', 2, 3)).toEqual({ type: 'move', index: 2 })
    expect(searchKeyAction('ArrowUp', 0, 3)).toEqual({ type: 'move', index: 0 })
    expect(searchKeyAction('End', 0, 3)).toEqual({ type: 'move', index: 2 })
    expect(searchKeyAction('Home', 2, 3)).toEqual({ type: 'move', index: 0 })
    expect(searchKeyAction('Enter', 1, 3)).toEqual({ type: 'choose', index: 1 })
    expect(searchKeyAction('a', 1, 3)).toEqual({ type: 'none' })
  })
})
