import type { ReactNode } from 'react'
import type { OpenedPreparation } from '../../../../app/session'
import type { Block } from '../../../../domain/preparation'
import { EntitySheetView } from '../../../organisms/EntitySheetView'
import { SessionPanel } from '../../../organisms/SessionPanel'
import type { EntitySheet } from '../useEntitySheet'
import styles from './PanelColumn.module.scss'

export interface PanelColumnProps {
  preparation: OpenedPreparation
  entitySheet: EntitySheet
  renderBlocks: (blocks: readonly Block[]) => ReactNode
}

/** The session panel, or the card open in it; the list keeps its position behind the card. */
export function PanelColumn({ preparation, entitySheet, renderBlocks }: PanelColumnProps) {
  const card = entitySheet.sheet ? preparation.cards.get(entitySheet.sheet.key) : undefined
  return (
    <>
      <div ref={entitySheet.listRef} className={styles.panelView} hidden={card !== undefined}>
        <SessionPanel groups={preparation.entities.groups} onOpen={entitySheet.open} />
      </div>
      {card && (
        <div key={card.key} className={styles.panelView}>
          <EntitySheetView card={card} onClose={entitySheet.close} backRef={entitySheet.backRef} renderBlocks={renderBlocks} />
        </div>
      )}
    </>
  )
}
