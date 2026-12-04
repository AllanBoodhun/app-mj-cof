import type { EntityKind } from '../../../domain/entities'
import type { SearchHit, SessionHit } from '../../../app/session'
import { ENTITY_GROUP_LABELS, SESSION_GROUP_LABEL } from '../../labels'

/** Kind of a group of results: an entity kind, or the sessions. */
export type HitKind = EntityKind | 'session'

/** The results of one kind, in the order of the search (best first). */
export interface HitGroup {
  kind: HitKind
  hits: SearchHit[]
}

/** Heading of each group of results, in display order: the groups of the panel, then the sessions. */
export const HIT_GROUP_LABELS: Record<HitKind, string> = { ...ENTITY_GROUP_LABELS, session: SESSION_GROUP_LABEL }

const KINDS = Object.keys(HIT_GROUP_LABELS) as HitKind[]

/** Groups of a session the result line sums up, in this order: PNJ, Lieux, Aussi cités. */
const SESSION_SUMMARY_KINDS: readonly EntityKind[] = ['npc', 'place', 'mentioned']

/** Results grouped by kind, in the order of the groups of the panel (PJ, PNJ, Lieux, Factions, Aussi cités), then Séances; no empty group. */
export function groupHits(hits: readonly SearchHit[]): HitGroup[] {
  return KINDS.map((kind) => ({ kind, hits: hits.filter((hit) => hit.kind === kind) })).filter((group) => group.hits.length > 0)
}

/** The names of the PNJ, places and names cited of a session, one list per group, for its result line. */
export function sessionSummaryNames(hit: SessionHit): string[][] {
  return SESSION_SUMMARY_KINDS.map((kind) => hit.groups.find((group) => group.kind === kind)?.entities.map((entity) => entity.name) ?? [])
}
