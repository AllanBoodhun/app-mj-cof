import { useLayoutEffect, useMemo, useRef } from 'react'
import type { SessionApp } from '../../../app/session'
import type { Block } from '../../../domain/preparation'
import { Message } from '../../atoms/Message'
import { EntityLinksContext, type EntityLinks } from '../../entityLinks'
import { APP_TITLE, LOADING, missingSessionLabel, OFFLINE_EMPTY, preparationMetaLabel, RECONNECT_LABEL, sessionLabel } from '../../labels'
import { SessionPicker } from '../../molecules/SessionPicker'
import { StatusNotice } from '../../molecules/StatusNotice'
import { BlockList } from '../../organisms/BlockList'
import { NotesBar } from '../../organisms/NotesBar'
import { ReadingColumn } from '../../organisms/ReadingColumn'
import { SearchBar } from '../../organisms/SearchBar'
import { SessionOutline } from '../../organisms/SessionOutline'
import { SignInPanel } from '../../organisms/SignInPanel'
import { SingleColumn } from '../../templates/SingleColumn'
import { ThreeColumns } from '../../templates/ThreeColumns'
import { PanelColumn } from './PanelColumn'
import { sessionIdentity } from './sessionIdentity'
import { SessionNotices } from './SessionNotices'
import { SignInNotice } from './SignInNotice'
import { STATUS_SHEET_KEY, useEntitySheet } from './useEntitySheet'
import { useNotesBar } from './useNotesBar'
import { usePendingNotes, withStorageDiagnostic } from './usePendingNotes'
import { useSceneScroll } from './useSceneScroll'
import { useSearch } from './useSearch'
import { useSceneState } from './useSceneState'
import { useVault } from './useVault'
import { VaultStatus } from './VaultStatus'

export interface SessionPageProps {
  app: SessionApp
}

const renderBlocks = (blocks: readonly Block[]) => <BlockList blocks={blocks} />

/** Session screen: the cached preparation first, then a refresh from Drive. */
export function SessionPage({ app }: SessionPageProps) {
  const vault = useVault(app)
  const { readingRef, scrollToScene } = useSceneScroll()
  const { snapshot, signedIn, signingIn, signInError, syncError } = vault
  const entitySheet = useEntitySheet(snapshot?.preparation?.cardOf)
  // Ctrl+K: only over a preparation, whose result opens in the panel like a link of the text.
  const search = useSearch(entitySheet.open, Boolean(snapshot?.preparation))
  // Adventure and `NN` of the session shown: the open card and the reading both follow it.
  const session = sessionIdentity(snapshot?.preparation)
  const scenes = useSceneState(app, snapshot?.preparation, readingRef, session)
  const notesBar = useNotesBar(app, snapshot?.preparation, scenes.playingScene, scenes.role)
  const notes = usePendingNotes(app, scenes.role)
  const resolveLink = snapshot?.preparation?.resolveLink
  const links = useMemo<EntityLinks | null>(
    () => (resolveLink ? { resolve: resolveLink, open: entitySheet.open } : null),
    [resolveLink, entitySheet.open],
  )

  // Another session on screen (another adventure or `NN`: Allan's choice, or the kept one left the vault): the open card closes.
  // The reading starts at its top: `useReadingScene` drops the anchor of the previous session.
  const shownSession = useRef(session)
  const { reset: resetSheet } = entitySheet
  useLayoutEffect(() => {
    if (shownSession.current === session) return
    shownSession.current = session
    resetSheet()
  }, [session, resetSheet])

  if (!snapshot) {
    return (
      <SingleColumn title={APP_TITLE}>
        <Message>{LOADING}</Message>
      </SingleColumn>
    )
  }

  // Nothing on this device yet: signing in comes first.
  if (!snapshot.cached && !signedIn) {
    return (
      <SingleColumn title={APP_TITLE}>
        {!vault.online && <StatusNotice>{OFFLINE_EMPTY}</StatusNotice>}
        <SignInPanel onSignIn={vault.signIn} busy={signingIn} label={signInError || syncError ? RECONNECT_LABEL : undefined}>
          <SignInNotice error={signInError} />
        </SignInPanel>
      </SingleColumn>
    )
  }

  const preparation = snapshot.preparation
  const shown = withStorageDiagnostic(snapshot, notes.storageRefused)

  return (
    <EntityLinksContext value={links}>
      <ThreeColumns
        title={APP_TITLE}
        readingRef={readingRef}
        outline={
          preparation && (
            <SessionOutline
              heading={sessionLabel(preparation.sessionNumber, preparation.sessionTitle)}
              picker={
                <SessionPicker
                  number={preparation.sessionNumber}
                  title={preparation.sessionTitle}
                  sessions={snapshot.sessions}
                  onChoose={(number) => void vault.chooseSession(number)}
                />
              }
              notice={snapshot.missingSession === null ? undefined : missingSessionLabel(snapshot.missingSession)}
              meta={preparationMetaLabel(preparation.adventure)}
              parts={preparation.content.parts}
              onSelectScene={scrollToScene}
              statusOf={scenes.statusOf}
              playingRank={scenes.playingRank}
              refresh={signedIn ? { ...vault.refresh, onReconnect: vault.signIn, reconnecting: signingIn } : undefined}
            />
          )
        }
        readingHeader={
          // Without a preparation there is no reading to keep in place: the header stays empty.
          preparation && (
            <SessionNotices
              snapshot={shown}
              vault={vault}
              notes={notes}
              scenes={scenes}
              onReturn={() => scenes.playing && scrollToScene(scenes.playing.number)}
              onDetails={(button) => entitySheet.open(STATUS_SHEET_KEY, button)}
            />
          )
        }
        reading={
          preparation ? (
            <ReadingColumn preparation={preparation.content} renderBlocks={renderBlocks} />
          ) : (
            <VaultStatus snapshot={shown} vault={vault} />
          )
        }
        readingFooter={notesBar && <NotesBar {...notesBar} />}
        panel={
          preparation && (
            <PanelColumn
              preparation={preparation}
              entitySheet={entitySheet}
              renderBlocks={renderBlocks}
              status={<VaultStatus snapshot={shown} vault={vault} onClose={entitySheet.close} backRef={entitySheet.backRef} />}
            />
          )
        }
      />
      {preparation && search.isOpen && <SearchBar search={preparation.search} onChoose={search.choose} onClose={search.close} />}
    </EntityLinksContext>
  )
}
