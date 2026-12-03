import type { Block } from '../preparation'
import type { SheetMeta } from '../vault'

/** Kind of an entity of the session panel, in the order of its groups. */
export type EntityKind = 'pc' | 'npc' | 'place' | 'faction' | 'mentioned'

/** Identity of a scene (Consistency Conventions): 1-based part rank, 1-based scene rank in its part, title. */
export interface SceneKey {
  part: number
  scene: number
  title: string
}

/** A character, place, faction or name of the session (AD-6). */
export interface SessionEntity {
  /** Entity key (AD-6): two mentions with the same key are the same entity. */
  key: string
  /** Name of the sheet, else of the `pnj` callout, else of the link target. */
  name: string
  kind: EntityKind
  /** One-line summary: the sheet `resume`, else the first line of a `pnj` callout. */
  summary?: string
  /** Scenes of the preparation where the entity appears, by `sceneId`. */
  sceneKeys: string[]
}

export interface EntityGroup {
  kind: EntityKind
  /** Sorted by name (`fr`). */
  entities: SessionEntity[]
}

export interface SceneEntities {
  key: SceneKey
  /** `sceneId(key)`. */
  id: string
  /** Keys of the entities that appear in the scene, in reading order. */
  entityKeys: string[]
}

export interface SessionEntities {
  /** All five groups, in `ENTITY_KINDS` order, empty ones included. */
  groups: EntityGroup[]
  /** Each scene of the preparation, in reading order, with its entities. */
  scenes: SceneEntities[]
}

/** What the session panel shows of an entity when it is opened. */
export interface EntityCard {
  key: string
  name: string
  kind: EntityKind
  /** True when the entity has a sheet in the adventure. */
  hasSheet: boolean
  /** The sheet `resume`; absent for a `pnj` callout, whose content is the body. */
  summary?: string
  /** `statut`, `faction` and `lieu` of the sheet. */
  meta: SheetMeta[]
  /** Body of the sheet, else content of the first `pnj` callout of the session, else empty. */
  blocks: Block[]
  /** For an entity without sheet: titles of the scenes that cite it, in reading order. */
  sceneTitles: string[]
}

/** Cards of a session by entity key, and how a `[[…]]` link reaches one of them. */
export interface EntityCards {
  cards: Map<string, EntityCard>
  /** Key of the card a link target opens, or null when it names none (rule, attachment, session file…). */
  resolve: (target: string) => string | null
}
