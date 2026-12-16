import type { ReactNode } from 'react'
import type { OpenedPreparation } from '../../../../app/session'
import type { Block } from '../../../../domain/preparation'
import { EntitySheetView } from '../../../organisms/EntitySheetView'
import { NoteCardView } from '../../../organisms/NoteCardView'
import { RuleSheetView } from '../../../organisms/RuleSheetView'
import { SessionCardView } from '../../../organisms/SessionCardView'
import { SessionPanel } from '../../../organisms/SessionPanel'
import { STATUS_SHEET_KEY, type EntitySheet } from '../useEntitySheet'
import styles from './PanelColumn.module.scss'

export interface PanelColumnProps {
  preparation: OpenedPreparation
  entitySheet: EntitySheet
  renderBlocks: (blocks: readonly Block[]) => ReactNode
  /** « État du grimoire », shown in place of the list when it is open. */
  status: ReactNode
}

/** The session panel, or the card, the session card, the rule card, the note card or « État du grimoire » open in it; the list keeps its position behind. */
export function PanelColumn({ preparation, entitySheet, renderBlocks, status }: PanelColumnProps) {
  const key = entitySheet.sheet?.key
  const statusOpen = key === STATUS_SHEET_KEY
  const open = key !== undefined && !statusOpen ? preparation.cardOf(key) : undefined
  const card = open?.kind === 'entity' ? open.card : undefined
  const sessionCard = open?.kind === 'session' ? open.card : undefined
  const ruleCard = open?.kind === 'rule' ? open.card : undefined
  const noteCard = open?.kind === 'note' ? open.card : undefined
  return (
    <>
      <div ref={entitySheet.listRef} className={styles.panelView} hidden={open !== undefined || statusOpen}>
        <SessionPanel groups={preparation.entities.groups} onOpen={entitySheet.open} />
      </div>
      {statusOpen && <div className={styles.panelView}>{status}</div>}
      {sessionCard && (
        <div key={sessionCard.key} className={styles.panelView}>
          <SessionCardView card={sessionCard} onClose={entitySheet.close} backRef={entitySheet.backRef} />
        </div>
      )}
      {ruleCard && (
        <div key={ruleCard.key} className={styles.panelView}>
          <RuleSheetView card={ruleCard} onClose={entitySheet.close} backRef={entitySheet.backRef} renderBlocks={renderBlocks} />
        </div>
      )}
      {noteCard && (
        <div key={noteCard.key} className={styles.panelView}>
          <NoteCardView card={noteCard} onClose={entitySheet.close} backRef={entitySheet.backRef} />
        </div>
      )}
      {card && (
        <div key={card.key} className={styles.panelView}>
          <EntitySheetView card={card} onClose={entitySheet.close} backRef={entitySheet.backRef} renderBlocks={renderBlocks} />
        </div>
      )}
    </>
  )
}
