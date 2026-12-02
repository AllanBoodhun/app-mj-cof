import type { Part } from '../domain/preparation'
import { locateScene, parseSceneKey, sceneAt, serializeSceneKey, type SceneRef } from '../domain/scenes'
import type { LocalState, TabLock } from '../ports'

/** Whether this tab leads the session (AD-10); `pending` until the lock answers. */
export type TabRole = 'pending' | 'leader' | 'follower'

/** The scene being played, as every surface reads it (AD-10). */
export type PlayingScene = { status: 'none' } | { status: 'playing'; scene: SceneRef }

/** What identifies a session and its scenes. */
export interface SessionScenes {
  adventure: string
  sessionNumber: number
  parts: readonly Part[]
}

export interface SceneTrackerDeps {
  state: LocalState
  lock: TabLock
}

const LEAD_LOCK = 'cof-mj:lead'
const NONE: PlayingScene = { status: 'none' }

/** `LocalState` key of the scene being played, per session (adventure, `NN`). */
export const playingSceneKey = (adventure: string, sessionNumber: number) =>
  `playing-scene:${adventure}:${sessionNumber}`

/**
 * Scene being played, kept per session (AD-10), and the one tab allowed to
 * change it. No deduction from `Journal.md` yet: without a local state, no scene.
 */
export function createSceneTracker({ state, lock }: SceneTrackerDeps) {
  let role: TabRole = 'pending'
  const keyOf = (session: SessionScenes) => playingSceneKey(session.adventure, session.sessionNumber)

  function resolve(session: SessionScenes, value: string | null): PlayingScene {
    const key = parseSceneKey(value)
    const scene = key && locateScene(session.parts, key)
    return scene ? { status: 'playing', scene } : NONE
  }

  return {
    role: (): TabRole => role,

    /** Asks to lead the session; `onRole` hears each change of role. Returns the function that gives up. */
    lead(onRole: (role: TabRole) => void): () => void {
      const update = (next: TabRole) => {
        role = next
        onRole(next)
      }
      const release = lock.acquire(LEAD_LOCK, { onLead: () => update('leader'), onWait: () => update('follower') })
      return () => {
        release()
        role = 'pending'
      }
    },

    /**
     * Scene being played in a session, found again after a re-read of the
     * preparation (title in its part, then rank), for display only: the stored
     * key stays as Allan set it, so that a scene missing from a transient
     * version comes back when its heading does.
     */
    playingScene(session: SessionScenes): PlayingScene {
      return resolve(session, state.get(keyOf(session)))
    },

    /** Marks the scene of rank `number` as played; null when this tab does not lead or the scene is unknown. */
    playScene(session: SessionScenes, number: number): PlayingScene | null {
      if (role !== 'leader') return null
      const scene = sceneAt(session.parts, number)
      if (!scene) return null
      state.set(keyOf(session), serializeSceneKey(scene.key))
      return { status: 'playing', scene }
    },

    /** Follows the scene another tab marks in the same session. Returns the unsubscribe. */
    watchPlayingScene(session: SessionScenes, listener: (scene: PlayingScene) => void): () => void {
      return state.subscribe(keyOf(session), (value) => listener(resolve(session, value)))
    },
  }
}

export type SceneTracker = ReturnType<typeof createSceneTracker>
