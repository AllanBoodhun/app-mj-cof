import type { JournalLine } from '../domain/journal'
import type { Part } from '../domain/preparation'
import { deduceScene, locateScene, parseSceneKey, sceneAt, serializeSceneKey, type SceneRef } from '../domain/scenes'
import { LEAD_LOCK, playingSceneKey, type LocalState, type TabLock } from '../ports'

/** Whether this tab leads the session (AD-10); `pending` until the lock answers. */
export type TabRole = 'pending' | 'leader' | 'follower'

/** Whether a tab of this role leads the session: the only one that writes (AD-10). */
export const leadsTab = (role: TabRole): boolean => role === 'leader'

/** The scene being played, as every surface reads it (AD-10); `deduced` when no scene is kept and the journal named it. */
export type PlayingScene = { status: 'none' } | { status: 'playing'; scene: SceneRef; deduced?: true }

/** What identifies a session and its scenes. */
export interface SessionScenes {
  adventure: string
  sessionNumber: number
  parts: readonly Part[]
  /** Lines of the session's journal: the scene is deduced from its last note when none is kept. */
  journal: readonly JournalLine[]
}

export interface SceneTrackerDeps {
  state: LocalState
  lock: TabLock
}

const NONE: PlayingScene = { status: 'none' }

/**
 * Scene being played, kept per session (AD-10), and the one tab allowed to
 * change it. With nothing kept for the session, the scene is deduced from the
 * last readable note of `Journal.md`, and never kept; a kept value, even one
 * no longer found in the preparation, prevents the deduction.
 */
export function createSceneTracker({ state, lock }: SceneTrackerDeps) {
  let role: TabRole = 'pending'
  const keyOf = (session: SessionScenes) => playingSceneKey(session.adventure, session.sessionNumber)

  function resolve(session: SessionScenes, value: string | null): PlayingScene {
    if (value === null) {
      const deduced = deduceScene(session.parts, session.journal)
      return deduced ? { status: 'playing', scene: deduced, deduced: true } : NONE
    }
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
      if (!leadsTab(role)) return null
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
