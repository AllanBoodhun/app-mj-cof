import { useLayoutEffect, useMemo, useRef } from 'react'
import type { SessionApp } from '../../../app/session'
import type { Block } from '../../../domain/preparation'
import { Message } from '../../atoms/Message'
import { EntityLinksContext, type EntityLinks } from '../../entityLinks'
import { missingSessionLabel, sessionLabel } from '../../labels'
import { SessionPicker } from '../../molecules/SessionPicker'
import { StatusNotice } from '../../molecules/StatusNotice'
import { BlockList } from '../../organisms/BlockList'
import { ReadingColumn } from '../../organisms/ReadingColumn'
import { SessionOutline } from '../../organisms/SessionOutline'
import { SignInPanel } from '../../organisms/SignInPanel'
import { SingleColumn } from '../../templates/SingleColumn'
import { ThreeColumns } from '../../templates/ThreeColumns'
import { LOADING, OFFLINE_EMPTY } from './messages'
import { PanelColumn } from './PanelColumn'
import { sessionIdentity } from './sessionIdentity'
import { SessionNotices } from './SessionNotices'
import { SignInNotice } from './SignInNotice'
import { STATUS_SHEET_KEY, useEntitySheet } from './useEntitySheet'
import { useSceneScroll } from './useSceneScroll'
import { useSceneState } from './useSceneState'
import { useVault } from './useVault'
import { VaultStatus } from './VaultStatus'

export interface SessionPageProps {
  app: SessionApp
}

const TITLE = 'Journal de quête'

const renderBlocks = (blocks: readonly Block[]) => <BlockList blocks={blocks} />

/** Session screen: the cached preparation first, then a refresh from Drive. */
export function SessionPage({ app }: SessionPageProps) {
  const vault = useVault(app)
  const { readingRef, scrollToScene } = useSceneScroll()
  const { snapshot, signedIn, signingIn, signInError, syncError } = vault
  const entitySheet = useEntitySheet(snapshot?.preparation?.cards)
  // Adventure and `NN` of the session shown: the open card and the reading both follow it.
  const session = sessionIdentity(snapshot?.preparation)
  const scenes = useSceneState(app, snapshot?.preparation, readingRef, session)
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
      <SingleColumn title={TITLE}>
        <Message>{LOADING}</Message>
      </SingleColumn>
    )
  }

  // Nothing on this device yet: signing in comes first.
  if (!snapshot.cached && !signedIn) {
    return (
      <SingleColumn title={TITLE}>
        {!vault.online && <StatusNotice>{OFFLINE_EMPTY}</StatusNotice>}
        <SignInPanel onSignIn={vault.signIn} busy={signingIn} label={signInError || syncError ? 'Se reconnecter' : undefined}>
          <SignInNotice error={signInError} />
        </SignInPanel>
      </SingleColumn>
    )
  }

  const preparation = snapshot.preparation

  return (
    <EntityLinksContext value={links}>
      <ThreeColumns
        title={TITLE}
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
              meta={`${preparation.adventure} · Préparation.md`}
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
              snapshot={snapshot}
              vault={vault}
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
            <VaultStatus snapshot={snapshot} vault={vault} />
          )
        }
        panel={
          preparation && (
            <PanelColumn
              preparation={preparation}
              entitySheet={entitySheet}
              renderBlocks={renderBlocks}
              status={<VaultStatus snapshot={snapshot} vault={vault} onClose={entitySheet.close} backRef={entitySheet.backRef} />}
            />
          )
        }
      />
    </EntityLinksContext>
  )
}
