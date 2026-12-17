import { useState, type ReactNode } from 'react'
import type { AdventureHome as Home, TabRole, VaultSnapshot } from '../../../../app/session'
import type { Block } from '../../../../domain/preparation'
import { ADVENTURE_NEEDS_NETWORK, APP_TITLE, DETAILS_LABEL, READ_ONLY_LABEL } from '../../../labels'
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
  notes: { count: number; overdue: boolean; unreadable?: boolean }
  /** Role of this tab (AD-10): only the leading tab changes adventure (story 3.10). */
  role: TabRole
  onLaunch: (number: number) => void
  renderBlocks: (blocks: readonly Block[]) => ReactNode
}

/**
 * The adventure home (story 3.8), in one column: the status line of the session screen,
 * so that a new tab can sign in and refresh from Drive, « État du grimoire » shown or
 * hidden by « Détails » below it, then the home itself.
 */
export function HomeScreen({ home, snapshot, vault, notes, role, onLaunch, renderBlocks }: HomeScreenProps) {
  const [details, setDetails] = useState(false)
  const line = statusLine(vault, snapshot.diagnostics.length, notes)
  // A tab still waiting for its role can choose nothing yet, without a note.
  const adventureNote = role === 'follower' ? READ_ONLY_LABEL : !vault.online ? ADVENTURE_NEEDS_NETWORK : null

  return (
    <SingleColumn title={APP_TITLE}>
      <StatusLine
        tone={line.tone}
        text={line.text}
        action={line.action}
        detailsLabel={DETAILS_LABEL}
        touch
        onDetails={() => setDetails((shown) => !shown)}
      />
      {details && <VaultStatus snapshot={snapshot} vault={vault} />}
      <AdventureHome
        {...home}
        onChooseAdventure={(name) => void vault.chooseAdventure(name)}
        adventureNote={adventureNote}
        busy={vault.syncing || role === 'pending'}
        sessions={snapshot.sessions}
        onLaunch={onLaunch}
        renderBlocks={renderBlocks}
      />
    </SingleColumn>
  )
}
