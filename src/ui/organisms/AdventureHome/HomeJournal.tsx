import type { JournalLine } from '../../../domain/journal'
import { HOUSE_RULE_LABEL, journalSourceLabel, noteMetaLabel, STATUS_SEPARATOR } from '../../labels'
import styles from './AdventureHome.module.scss'

export interface HomeJournalProps {
  /** `NN` of the last session played (AD-10). */
  number: number
  /** Every line of its journal, in the order of the file. */
  lines: readonly JournalLine[]
}

/**
 * The notes of the last session played (story 3.9): its source above, then one item
 * per line of the journal. A note shows « heure · scène · texte » without its ID,
 * with its « Règle maison » mark; any other line shows as written. Plain text only.
 */
export function HomeJournal({ number, lines }: HomeJournalProps) {
  return (
    <div className={styles.block}>
      <p className={styles.source}>{journalSourceLabel(number)}</p>
      <ul className={styles.journal}>
        {lines.map((line, index) =>
          line.kind === 'note' ? (
            <li key={index}>
              {`${noteMetaLabel(line.note.time, line.note.scene)}${STATUS_SEPARATOR}${line.note.text}`}
              {line.note.houseRule && <span className={styles.mark}>{HOUSE_RULE_LABEL}</span>}
            </li>
          ) : (
            <li key={index}>{line.text}</li>
          ),
        )}
      </ul>
    </div>
  )
}
