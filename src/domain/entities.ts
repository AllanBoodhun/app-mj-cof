// Entities of a session (AD-6). This file is the door of the domain: the
// modules of `entities/` are reached through it only.
export type * from './entities/model'
export type { LinkName } from './entities/links'
export { linkName } from './entities/links'
export { ENTITY_KINDS, sceneId, sessionEntities } from './entities/session'
export { entityCards } from './entities/cards'
export { adventureAppearances } from './entities/appearances'
export { placeLinks } from './entities/places'
export { excerpt, firstPlainLine, MAX_EXCERPT_LENGTH } from './entities/excerpt'
