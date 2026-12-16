import type { SceneKey } from './entities'
import { OFF_SCENE_TITLE } from './glossary'
import { cleanSceneTitle, type JournalLine } from './journal'
import { sameSceneTitle } from './names'
import type { Part } from './preparation'

// Scene being read and scene being played (AD-10). Pure logic: the
// application keeps the state, the interface measures the positions.

/** A scene of a preparation, found by its rank or its key. */
export interface SceneRef {
  /** Identity of the scene (Consistency Conventions). */
  key: SceneKey
  /** 1-based rank of the scene in the whole session (`Scene.number`). */
  number: number
  /** Title of its part, as written. */
  partTitle: string
}

function refOf(parts: readonly Part[], partIndex: number, sceneIndex: number): SceneRef {
  const part = parts[partIndex]
  const scene = part.scenes[sceneIndex]
  return {
    key: { part: partIndex + 1, scene: sceneIndex + 1, title: scene.title },
    number: scene.number,
    partTitle: part.title,
  }
}

/** The scene of a given rank in the session, or null when there is none. */
export function sceneAt(parts: readonly Part[], number: number): SceneRef | null {
  for (const [p, part] of parts.entries()) {
    const s = part.scenes.findIndex((scene) => scene.number === number)
    if (s >= 0) return refOf(parts, p, s)
  }
  return null
}

/**
 * Finds a scene again after a re-read of the preparation (AD-10): by its
 * title in its part, then by its rank in its part; null when neither exists.
 */
export function locateScene(parts: readonly Part[], key: SceneKey): SceneRef | null {
  const partIndex = key.part - 1
  const part = parts[partIndex]
  if (!part) return null
  const byTitle = part.scenes.findIndex((scene) => sameSceneTitle(scene.title, key.title))
  if (byTitle >= 0) return refOf(parts, partIndex, byTitle)
  const byRank = key.scene - 1
  return byRank >= 0 && byRank < part.scenes.length ? refOf(parts, partIndex, byRank) : null
}

/**
 * Scene being played deduced from the journal (AD-10): the scene named by the
 * last readable note, the first of that title in the order of the parts; null
 * when that note is off scene or names no scene. Older notes are never read.
 */
export function deduceScene(parts: readonly Part[], journal: readonly JournalLine[]): SceneRef | null {
  const last = journal.findLast((line) => line.kind === 'note')
  if (last?.kind !== 'note' || sameSceneTitle(last.note.scene, OFF_SCENE_TITLE)) return null
  // A note freezes the title as `cleanSceneTitle` writes it.
  for (const [p, part] of parts.entries()) {
    const s = part.scenes.findIndex((scene) => sameSceneTitle(cleanSceneTitle(scene.title), last.note.scene))
    if (s >= 0) return refOf(parts, p, s)
  }
  return null
}

/** How the outline shows a scene: several states may hold at once. */
export interface SceneStatus {
  /** The scene Allan marked as being played. */
  playing: boolean
  /** The scene the reading column shows. */
  reading: boolean
  /** A scene before the one being played. */
  done: boolean
}

/** State of the scene of rank `number`, given the ranks of the scene played and of the scene read (null for none). */
export function sceneStatus(number: number, playing: number | null, reading: number | null): SceneStatus {
  return {
    playing: playing === number,
    reading: reading === number,
    done: playing !== null && number < playing,
  }
}

/**
 * Scene being read: the last scene whose title has passed the top of the
 * reading column, or null before the first scene. `sceneTops[i]` is the top
 * of the scene of rank `i + 1`, in the same coordinates as `viewportTop`.
 */
export function readingSceneAt(sceneTops: readonly number[], viewportTop: number): number | null {
  let reading: number | null = null
  for (const [index, top] of sceneTops.entries()) {
    if (top > viewportTop) break
    reading = index + 1
  }
  return reading
}

/** Text form of a scene key, as kept by `LocalState`. */
export function serializeSceneKey(key: SceneKey): string {
  return JSON.stringify({ part: key.part, scene: key.scene, title: key.title })
}

/** Scene key read back from `LocalState`, or null when the value is absent or not a key. */
export function parseSceneKey(value: string | null): SceneKey | null {
  if (!value) return null
  try {
    const parsed: unknown = JSON.parse(value)
    if (typeof parsed !== 'object' || parsed === null) return null
    const { part, scene, title } = parsed as Record<string, unknown>
    if (!Number.isInteger(part) || !Number.isInteger(scene) || typeof title !== 'string') return null
    return { part: part as number, scene: scene as number, title }
  } catch {
    return null
  }
}
