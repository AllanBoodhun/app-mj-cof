// Pure scene helpers the interface needs (AD-1: `ui/` reaches the domain through `app/`).
export type { SceneKey } from '../domain/entities'
export type { SceneRef, SceneStatus } from '../domain/scenes'
export { locateScene, readingSceneAt, sceneAt, sceneCount, sceneStatus } from '../domain/scenes'
