import type { EntityKind } from '../../../domain/entities'
import type { NameHit } from '../../../app/session'
import { ENTITY_GROUP_LABELS } from '../../labels'

/** The results of one kind, in the order of the search (best first). */
export interface HitGroup {
  kind: EntityKind
  hits: NameHit[]
}

const KINDS = Object.keys(ENTITY_GROUP_LABELS) as EntityKind[]

/** Results grouped by kind, in the order of the groups of the panel (PJ, PNJ, Lieux, Factions, Aussi cités); no empty group. */
export function groupHits(hits: readonly NameHit[]): HitGroup[] {
  return KINDS.map((kind) => ({ kind, hits: hits.filter((hit) => hit.kind === kind) })).filter((group) => group.hits.length > 0)
}
