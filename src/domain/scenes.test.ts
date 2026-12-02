import { describe, expect, it } from 'vitest'
import { analyzePreparation } from './preparation'
import {
  locateScene,
  parseSceneKey,
  readingSceneAt,
  sceneAt,
  sceneCount,
  sceneStatus,
  serializeSceneKey,
} from './scenes'

const parts = (markdown: string) => analyzePreparation(markdown).preparation.parts

const PORT_ULYSSE = parts(
  [
    'Synopsis.',
    '# Port Ulysse',
    '## Rendez-vous au Chat Pito',
    '## Le port à l’aube',
    '# Exploration de la côte',
    '## Le mage dans sa grotte',
  ].join('\n\n'),
)

describe('scenes — one test per row of the matrix', () => {
  it('Marquer: the scene played is shown playing, the scenes before it done', () => {
    expect(sceneStatus(2, 2, 2)).toEqual({ playing: true, reading: true, done: false })
    expect(sceneStatus(1, 2, 2)).toEqual({ playing: false, reading: false, done: true })
    expect(sceneStatus(3, 2, 2)).toEqual({ playing: false, reading: false, done: false })
  })

  it('Lire ailleurs: the scene read and the scene played are told apart', () => {
    expect(sceneStatus(1, 2, 1)).toEqual({ playing: false, reading: true, done: true })
    expect(sceneStatus(2, 2, 1)).toEqual({ playing: true, reading: false, done: false })
  })

  it('no scene played: nothing is done', () => {
    expect(sceneStatus(1, null, 3)).toEqual({ playing: false, reading: false, done: false })
  })

  it('Revenir: the scene read is the last title that passed the top of the column', () => {
    // Tops relative to the column: scene 2 was just brought to the top.
    expect(readingSceneAt([-900, 0, 700], 0)).toBe(2)
    expect(readingSceneAt([-900, -10, 700], 0)).toBe(2)
    expect(readingSceneAt([-900, 5, 700], 0)).toBe(1)
    expect(readingSceneAt([-1600, -700, -1], 0)).toBe(3)
  })

  it('Avant la 1re scène: no scene read in the preamble', () => {
    expect(readingSceneAt([40, 900], 0)).toBeNull()
    expect(readingSceneAt([], 0)).toBeNull()
  })

  it('Titre inchangé: a scene is found by its title in its part, even when moved', () => {
    const moved = parts('# Port Ulysse\n\n## Prologue\n\n## Rendez-vous au Chat Pito\n\n## Le port à l’aube\n')
    expect(locateScene(moved, { part: 1, scene: 2, title: 'Le port à l’aube' })).toEqual({
      key: { part: 1, scene: 3, title: 'Le port à l’aube' },
      number: 3,
      partTitle: 'Port Ulysse',
    })
  })

  it('Titre renommé: a scene renamed in Obsidian is found by its rank in its part', () => {
    const renamed = parts('# Port Ulysse\n\n## Rendez-vous au Chat Pito\n\n## Le port au matin\n\n# Exploration\n\n## Grotte\n')
    expect(locateScene(renamed, { part: 1, scene: 2, title: 'Le port à l’aube' })).toEqual({
      key: { part: 1, scene: 2, title: 'Le port au matin' },
      number: 2,
      partTitle: 'Port Ulysse',
    })
  })

  it('Scène supprimée: neither title nor rank found gives no scene', () => {
    const removed = parts('# Port Ulysse\n\n## Rendez-vous au Chat Pito\n\n# Exploration\n\n## Grotte\n')
    expect(locateScene(removed, { part: 1, scene: 2, title: 'Le port à l’aube' })).toBeNull()
    expect(locateScene(removed, { part: 3, scene: 1, title: 'Grotte' })).toBeNull()
  })

  it('finds a scene by its rank in the session, across parts', () => {
    expect(sceneAt(PORT_ULYSSE, 3)).toEqual({
      key: { part: 2, scene: 1, title: 'Le mage dans sa grotte' },
      number: 3,
      partTitle: 'Exploration de la côte',
    })
    expect(sceneAt(PORT_ULYSSE, 4)).toBeNull()
    expect(sceneCount(PORT_ULYSSE)).toBe(3)
  })

  it('keeps a scene key as text and reads it back, rejecting anything else', () => {
    const key = { part: 1, scene: 2, title: 'Le port à l’aube' }
    expect(parseSceneKey(serializeSceneKey(key))).toEqual(key)
    for (const value of [null, '', 'oops', '{"part":"1","scene":2,"title":"x"}', 'null', '3']) {
      expect(parseSceneKey(value)).toBeNull()
    }
  })
})
