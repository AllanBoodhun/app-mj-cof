import type { VaultSnapshot } from '../../../../app/session'
import { DETAILS_LABEL, SEARCH_OPEN_LABEL } from '../../../labels'
import { AwayBanner } from '../../../molecules/AwayBanner'
import { ReadingBanner } from '../../../molecules/ReadingBanner'
import { StatusLine } from '../../../molecules/StatusLine'
import type { SceneState } from '../useSceneState'
import { statusLine } from '../statusLine'
import type { VaultState } from '../useVault'

export interface SessionNoticesProps {
  snapshot: VaultSnapshot
  vault: VaultState
  scenes: SceneState
  /** Notes waiting in the outbox, as the leading tab shows them (none in any other tab). */
  notes: { count: number; overdue: boolean; unreadable?: boolean }
  onReturn: () => void
  /** Opens « État du grimoire » in the panel; the button gets the focus back when it closes. */
  onDetails: (button: HTMLElement) => void
  /** Opens the search from the magnifier; absent (no magnifier) where the main pointer is fine. */
  onSearch?: (button: HTMLElement) => void
}

/**
 * The header above the reading scroller while a preparation is shown: the reading banner,
 * the reminder and the status line, always these three and each of fixed height, so that
 * no state of the vault nor change of scene ever moves the text (AD-10). The long messages,
 * the folder form and the diagnostics are in « État du grimoire », behind « Détails ».
 */
export function SessionNotices({ snapshot, vault, scenes, notes, onReturn, onDetails, onSearch }: SessionNoticesProps) {
  if (!snapshot.preparation) return null
  const line = statusLine(vault, snapshot.diagnostics.length, notes)

  return (
    <>
      <ReadingBanner
        reading={scenes.reading}
        noPlaying={scenes.playing === null}
        readOnly={scenes.readOnly}
        onPlay={scenes.playReading}
        canPlay={scenes.canPlay}
        playDisabled={scenes.playDisabled}
      />
      <AwayBanner readingNumber={scenes.readingNumber} playing={scenes.playing} away={scenes.away} onReturn={onReturn} />
      <StatusLine
        tone={line.tone}
        text={line.text}
        action={line.action}
        detailsLabel={DETAILS_LABEL}
        onDetails={onDetails}
        search={onSearch && { label: SEARCH_OPEN_LABEL, onSearch }}
      />
    </>
  )
}
