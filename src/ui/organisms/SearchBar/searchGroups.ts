import type { EntityKind } from '../../../domain/entities'
import type { SearchHit, SessionHit } from '../../../app/session'
import { ENTITY_GROUP_LABELS, RULE_GROUP_LABEL, SESSION_GROUP_LABEL } from '../../labels'

/** Kind of a group of results: an entity kind, the sessions or the rules. */
export type HitKind = EntityKind | 'session' | 'rule'

/** The results of one kind, in the order of the search (best first). */
export interface HitGroup {
  kind: HitKind
  hits: SearchHit[]
}

/** Heading of each group of results, in display order: the groups of the panel, the sessions, then the rules. */
export const HIT_GROUP_LABELS: Record<HitKind, string> = { ...ENTITY_GROUP_LABELS, session: SESSION_GROUP_LABEL, rule: RULE_GROUP_LABEL }

const KINDS = Object.keys(HIT_GROUP_LABELS) as HitKind[]
/** The same kinds, the rules first: when a rule is the very text typed. */
const RULES_FIRST: HitKind[] = ['rule', ...KINDS.filter((kind) => kind !== 'rule')]

/** Groups of a session the result line sums up, in this order: PNJ, Lieux, Aussi cités. */
const SESSION_SUMMARY_KINDS: readonly EntityKind[] = ['npc', 'place', 'mentioned']

/**
 * Results grouped by kind, in the order of the groups of the panel (PJ, PNJ, Lieux, Factions, Aussi cités),
 * then Séances, then Règles; Règles first when its first result is exact (as the search tells it); no empty group.
 */
export function groupHits(hits: readonly SearchHit[]): HitGroup[] {
  const firstRule = hits.find((hit) => hit.kind === 'rule')
  return (firstRule?.exact ? RULES_FIRST : KINDS).map((kind) => ({ kind, hits: hits.filter((hit) => hit.kind === kind) })).filter((group) => group.hits.length > 0)
}

/** The names of the PNJ, places and names cited of a session, one list per group, for its result line. */
export function sessionSummaryNames(hit: SessionHit): string[][] {
  return SESSION_SUMMARY_KINDS.map((kind) => hit.groups.find((group) => group.kind === kind)?.entities.map((entity) => entity.name) ?? [])
}
