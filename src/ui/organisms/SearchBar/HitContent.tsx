import type { SearchHit } from '../../../app/session'
import { EntityAvatar } from '../../atoms/EntityAvatar'
import { noteExcerpt, noteMetaLabel, placeSummaryLabel, ruleSourceLabel, sessionLabel, sessionSummaryLabel } from '../../labels'
import { EntityOrigin } from '../../molecules/EntityOrigin'
import { sessionSummaryNames } from './searchGroups'
import styles from './SearchBar.module.scss'

/**
 * What an option shows: a name with its avatar, origin and place links; a session with its names;
 * a note with its session, time and scene, then the start of its text; a rule with its source and first line.
 */
export function HitContent({ hit }: { hit: SearchHit }) {
  if (hit.kind === 'note') {
    return (
      <span className={styles.text}>
        <span className={styles.place}>{sessionLabel(hit.number, noteMetaLabel(hit.time, hit.scene))}</span>
        <span className={styles.excerpt}>{noteExcerpt(hit.text)}</span>
      </span>
    )
  }
  if (hit.kind === 'rule') {
    return (
      <span className={styles.text}>
        <span className={styles.name}>{hit.name}</span>
        <span className={styles.source}>{ruleSourceLabel(hit.source)}</span>
        {hit.excerpt && <span className={styles.excerpt}>{hit.excerpt}</span>}
      </span>
    )
  }
  if (hit.kind === 'session') {
    const summary = sessionSummaryLabel(sessionSummaryNames(hit))
    return (
      <span className={styles.text}>
        <span className={styles.name}>{sessionLabel(hit.number, hit.title)}</span>
        {summary && <span className={styles.place}>{summary}</span>}
      </span>
    )
  }
  const place = hit.place && placeSummaryLabel(hit.place.npcs.map((npc) => npc.name), hit.place.sessions.map((s) => s.number))
  return (
    <>
      <EntityAvatar name={hit.name} kind={hit.kind} />
      <span className={styles.text}>
        <span className={styles.name}>{hit.name}</span>
        {hit.origin && <EntityOrigin origin={hit.origin} />}
        {place && <span className={styles.place}>{place}</span>}
      </span>
    </>
  )
}
