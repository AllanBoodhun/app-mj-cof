import type { EntityKind } from '../../../domain/entities'
import type { SearchHit, SessionHit } from '../../../app/session'
import { ENTITY_GROUP_LABELS, NOTE_GROUP_LABEL, RULE_GROUP_LABEL, SESSION_GROUP_LABEL } from '../../labels'

/** Kind of a group of results: an entity kind, the sessions, the notes or the rules. */
export type HitKind = EntityKind | 'session' | 'note' | 'rule'

/** The results of one kind, in the order of the search. */
export interface HitGroup {
  kind: HitKind
  hits: SearchHit[]
}

/** Heading of each group of results. */
export const HIT_GROUP_LABELS: Record<HitKind, string> = {
  ...ENTITY_GROUP_LABELS,
  session: SESSION_GROUP_LABEL,
  note: NOTE_GROUP_LABEL,
  rule: RULE_GROUP_LABEL,
}

/** Groups of a session the result line sums up, in this order: PNJ, Lieux, Aussi cités. */
const SESSION_SUMMARY_KINDS: readonly EntityKind[] = ['npc', 'place', 'mentioned']

/** The consecutive results of the same kind in one group, in the order the search gives (its display order); no empty group. */
export function groupHits(hits: readonly SearchHit[]): HitGroup[] {
  const groups: HitGroup[] = []
  for (const hit of hits) {
    const last = groups.at(-1)
    if (last?.kind === hit.kind) last.hits.push(hit)
    else groups.push({ kind: hit.kind, hits: [hit] })
  }
  return groups
}

/** The names of the PNJ, places and names cited of a session, one list per group, for its result line. */
export function sessionSummaryNames(hit: SessionHit): string[][] {
  return SESSION_SUMMARY_KINDS.map((kind) => hit.groups.find((group) => group.kind === kind)?.entities.map((entity) => entity.name) ?? [])
}
