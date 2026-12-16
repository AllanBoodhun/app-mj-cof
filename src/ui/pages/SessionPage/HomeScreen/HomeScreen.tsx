import { useState, type ReactNode } from 'react'
import type { AdventureHome as Home, VaultSnapshot } from '../../../../app/session'
import type { Block } from '../../../../domain/preparation'
import { APP_TITLE, DETAILS_LABEL } from '../../../labels'
import { StatusLine } from '../../../molecules/StatusLine'
import { AdventureHome } from '../../../organisms/AdventureHome'
import { SingleColumn } from '../../../templates/SingleColumn'
import { statusLine } from '../statusLine'
import type { VaultState } from '../useVault'
import { VaultStatus } from '../VaultStatus'

export interface HomeScreenProps {
  home: Home
  /** The snapshot as the status shows it, the refused storage among its diagnostics. */
  snapshot: VaultSnapshot
  vault: VaultState
  /** Notes waiting in the outbox, as the leading tab shows them (none in any other tab). */
  notes: { count: number; overdue: boolean }
  onLaunch: (number: number) => void
  renderBlocks: (blocks: readonly Block[]) => ReactNode
}

/**
 * The adventure home (story 3.8), in one column: the status line of the session screen,
 * so that a new tab can sign in and refresh from Drive, « État du grimoire » shown or
 * hidden by « Détails » below it, then the home itself.
 */
export function HomeScreen({ home, snapshot, vault, notes, onLaunch, renderBlocks }: HomeScreenProps) {
  const [details, setDetails] = useState(false)
  const line = statusLine(vault, snapshot.diagnostics.length, notes)

  return (
    <SingleColumn title={APP_TITLE}>
      <StatusLine
        tone={line.tone}
        text={line.text}
        action={line.action}
        detailsLabel={DETAILS_LABEL}
        onDetails={() => setDetails((shown) => !shown)}
      />
      {details && <VaultStatus snapshot={snapshot} vault={vault} />}
      <AdventureHome {...home} sessions={snapshot.sessions} onLaunch={onLaunch} renderBlocks={renderBlocks} />
    </SingleColumn>
  )
}
