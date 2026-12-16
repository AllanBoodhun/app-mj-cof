import { useId, useState, type ReactNode } from 'react'
import type { Block } from '../../../domain/preparation'
import type { JournalLine } from '../../../domain/journal'
import { Button } from '../../atoms/Button'
import {
  emptyRecapLabel,
  LAST_EVENT_LABEL,
  launchLabel,
  NO_SESSION_TO_LAUNCH,
  OPEN_THREADS_LABEL,
  PREVIOUSLY_TITLE,
  recapSourceLabel,
  SESSION_TO_LAUNCH_LABEL,
} from '../../labels'
import { SessionPicker, type SessionPickerOption } from '../../molecules/SessionPicker'
import styles from './AdventureHome.module.scss'
import { HomeJournal } from './HomeJournal'

export interface AdventureHomeProps {
  adventure: string
  /** Sections « Dernier événement » and « Fils en suspens » of `Aventure.md`; empty when missing. */
  lastEvent: readonly Block[]
  threads: readonly Block[]
  /** Journal of the last session played (story 3.9), when it has a line; no block otherwise. */
  journal?: { number: number; lines: readonly JournalLine[] }
  /** Sessions that have a preparation, from the most recent to the oldest; one is proposed (AD-10). */
  sessions: readonly SessionPickerOption[]
  /** Called with the `NN` of the session to launch. */
  onLaunch: (number: number) => void
  /** Renders a list of blocks (the page passes `BlockList` out of any link context: links stay plain text). */
  renderBlocks: (blocks: readonly Block[]) => ReactNode
}

interface RecapBlockProps {
  section: string
  blocks: readonly Block[]
  renderBlocks: AdventureHomeProps['renderBlocks']
}

/** A block of « Précédemment »: its source above, then its section, or a message when it is empty. */
function RecapBlock({ section, blocks, renderBlocks }: RecapBlockProps) {
  return (
    <div className={styles.block}>
      <p className={styles.source}>{recapSourceLabel(section)}</p>
      {blocks.length > 0 ? renderBlocks(blocks) : <p className={styles.empty}>{emptyRecapLabel(section)}</p>}
    </div>
  )
}

/**
 * Home of the adventure (story 3.8): its name, « Précédemment » from `Aventure.md`
 * and the notes of the last session played (story 3.9),
 * then the session to launch, proposed by default, and « Lancer la séance ».
 */
export function AdventureHome({ adventure, lastEvent, threads, journal, sessions, onLaunch, renderBlocks }: AdventureHomeProps) {
  const titleId = useId()
  const proposed = sessions.find((session) => session.proposed) ?? sessions[0]
  const [chosen, setChosen] = useState<number | null>(null)
  // A chosen session that left the vault gives way to the proposed one.
  const selected = sessions.find((session) => session.number === chosen) ?? proposed
  return (
    <section className={styles.home} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.adventure}>
        {adventure}
      </h2>
      <section className={styles.recap} aria-label={PREVIOUSLY_TITLE}>
        <h3 className={styles.title}>{PREVIOUSLY_TITLE}</h3>
        <RecapBlock section={LAST_EVENT_LABEL} blocks={lastEvent} renderBlocks={renderBlocks} />
        <RecapBlock section={OPEN_THREADS_LABEL} blocks={threads} renderBlocks={renderBlocks} />
        {journal && <HomeJournal number={journal.number} lines={journal.lines} />}
      </section>
      <div className={styles.launch}>
        {selected ? (
          <>
            <p className={styles.source}>{SESSION_TO_LAUNCH_LABEL}</p>
            <SessionPicker number={selected.number} title={selected.title} sessions={sessions} onChoose={setChosen} />
          </>
        ) : (
          <p role="status" className={styles.empty}>
            {NO_SESSION_TO_LAUNCH}
          </p>
        )}
        <div>
          <Button disabled={!selected} onClick={() => selected && onLaunch(selected.number)}>
            {launchLabel(selected?.number, selected?.title)}
          </Button>
        </div>
      </div>
    </section>
  )
}
