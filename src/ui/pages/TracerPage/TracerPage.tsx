import { useLayoutEffect, useMemo, useRef } from 'react'
import type { Tracer } from '../../../app/tracer'
import type { Block } from '../../../domain/preparation'
import { Message } from '../../atoms/Message'
import { EntityLinksContext, type EntityLinks } from '../../entityLinks'
import { missingSessionLabel, sessionLabel } from '../../labels'
import { AwayBanner } from '../../molecules/AwayBanner'
import { FolderForm } from '../../molecules/FolderForm'
import { ReadingBanner } from '../../molecules/ReadingBanner'
import { SessionPicker } from '../../molecules/SessionPicker'
import { StatusNotice } from '../../molecules/StatusNotice'
import { BlockList } from '../../organisms/BlockList'
import { EntitySheetView } from '../../organisms/EntitySheetView'
import { ReadingColumn } from '../../organisms/ReadingColumn'
import { SessionOutline } from '../../organisms/SessionOutline'
import { SessionPanel } from '../../organisms/SessionPanel'
import { SignInPanel } from '../../organisms/SignInPanel'
import { SingleColumn } from '../../templates/SingleColumn'
import { ThreeColumns } from '../../templates/ThreeColumns'
import {
  CACHE_KEPT,
  CACHED_NEEDS_SIGN_IN,
  DIAGNOSTICS,
  LOADING,
  NEEDS_SIGN_IN,
  NO_PREPARATION,
  OFFLINE,
  OFFLINE_EMPTY,
  READ_ERRORS,
  REFRESHING,
  SIGN_IN_ERRORS,
} from './messages'
import styles from './TracerPage.module.scss'
import { useEntitySheet } from './useEntitySheet'
import { useSceneScroll } from './useSceneScroll'
import { useSceneState } from './useSceneState'
import { useVault } from './useVault'

export interface TracerPageProps {
  tracer: Tracer
}

const TITLE = 'Journal de quête'

/** Session screen: the cached preparation first, then a refresh from Drive. */
export function TracerPage({ tracer }: TracerPageProps) {
  const vault = useVault(tracer)
  const { readingRef, scrollToScene } = useSceneScroll()
  const { snapshot, signedIn, signingIn, signInError, syncError } = vault
  const entitySheet = useEntitySheet(snapshot?.preparation?.cards)
  const scenes = useSceneState(tracer, snapshot?.preparation, readingRef)
  const resolveLink = snapshot?.preparation?.resolveLink
  const links = useMemo<EntityLinks | null>(
    () => (resolveLink ? { resolve: resolveLink, open: entitySheet.open } : null),
    [resolveLink, entitySheet.open],
  )

  // Another session on screen (Allan's choice, or the kept one left the vault): the open card closes (lot 6).
  // The reading starts at its top: `useReadingScene` drops the anchor of the previous session.
  const sessionNumber = snapshot?.preparation?.sessionNumber ?? null
  const shownSession = useRef(sessionNumber)
  const { reset: resetSheet } = entitySheet
  useLayoutEffect(() => {
    if (shownSession.current === sessionNumber) return
    shownSession.current = sessionNumber
    resetSheet()
  }, [sessionNumber, resetSheet])

  if (!snapshot) {
    return (
      <SingleColumn title={TITLE}>
        <Message>{LOADING}</Message>
      </SingleColumn>
    )
  }

  const signInLabel = signInError || syncError ? 'Se reconnecter' : undefined
  const signInNotice = signInError && (
    <Message tone="warning" detail={signInError.detail}>
      {SIGN_IN_ERRORS[signInError.kind]}
    </Message>
  )

  // Nothing on this device yet: signing in comes first, as in the first slice.
  if (!snapshot.cached && !signedIn) {
    return (
      <SingleColumn title={TITLE}>
        {!vault.online && <StatusNotice>{OFFLINE_EMPTY}</StatusNotice>}
        <SignInPanel onSignIn={vault.signIn} busy={signingIn} label={signInLabel}>
          {signInNotice}
        </SignInPanel>
      </SingleColumn>
    )
  }

  const reconnect = { label: 'Se reconnecter', onClick: vault.signIn, disabled: signingIn }
  const retry = { label: 'Réessayer', onClick: vault.sync, disabled: vault.syncing }
  const kept = snapshot.preparation ? ` ${CACHE_KEPT}` : ''

  const preparation = snapshot.preparation
  // Status messages stay above the reading scroller: always visible, they never move the text.
  // The reading banner and the reminder come first: the scene read and played stay in sight (AD-10).
  // Both keep their height in every state, so that a change of scene never moves the reading.
  const notices = (
    <>
      {preparation && (
        <ReadingBanner
          reading={scenes.reading}
          noPlaying={scenes.playing === null}
          readOnly={scenes.readOnly}
          onPlay={scenes.playReading}
          canPlay={scenes.canPlay}
          playDisabled={scenes.playDisabled}
        />
      )}
      {preparation && (
        <AwayBanner
          readingNumber={scenes.readingNumber}
          playing={scenes.playing}
          away={scenes.away}
          onReturn={() => scenes.playing && scrollToScene(scenes.playing.number)}
        />
      )}
      {!vault.online ? (
        <StatusNotice>{snapshot.cached ? OFFLINE : OFFLINE_EMPTY}</StatusNotice>
      ) : syncError ? (
        <StatusNotice
          tone="warning"
          detail={syncError.detail}
          action={NEEDS_SIGN_IN.has(syncError.kind) ? reconnect : retry}
        >
          {READ_ERRORS[syncError.kind] + kept}
        </StatusNotice>
      ) : (
        !signedIn && (
          <StatusNotice
            action={{ label: signingIn ? 'Connexion…' : 'Se connecter pour actualiser', onClick: vault.signIn, disabled: signingIn }}
          >
            {CACHED_NEEDS_SIGN_IN}
          </StatusNotice>
        )
      )}
      {signInNotice}
      {signedIn && (
        <FolderForm value={vault.folder} onChange={vault.setFolder} onSubmit={vault.sync} busy={vault.syncing} />
      )}
      {/* Only for a sync Allan asked for or the first one: a background refresh never shows here (lot 10). */}
      {vault.syncing && <Message>{snapshot.cached ? REFRESHING : LOADING}</Message>}
      {snapshot.diagnostics.length > 0 && (
        <StatusNotice items={snapshot.diagnostics.map((d) => (d.path ? `${d.path} : ${d.message}` : d.message))}>
          {DIAGNOSTICS}
        </StatusNotice>
      )}
      {!preparation && !vault.syncing && (snapshot.cached || vault.synced) && <Message>{NO_PREPARATION}</Message>}
    </>
  )

  const card = preparation && entitySheet.sheet ? preparation.cards.get(entitySheet.sheet.key) : undefined
  const renderBlocks = (blocks: readonly Block[]) => <BlockList blocks={blocks} />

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
        readingHeader={notices}
        reading={
          preparation && (
            <ReadingColumn preparation={preparation.content} renderBlocks={renderBlocks} />
          )
        }
        panel={
          preparation && (
            <>
              <div ref={entitySheet.listRef} className={styles.panelView} hidden={card !== undefined}>
                <SessionPanel groups={preparation.entities.groups} onOpen={entitySheet.open} />
              </div>
              {card && (
                <div key={card.key} className={styles.panelView}>
                  <EntitySheetView
                    card={card}
                    onClose={entitySheet.close}
                    backRef={entitySheet.backRef}
                    renderBlocks={renderBlocks}
                  />
                </div>
              )}
            </>
          )
        }
      />
    </EntityLinksContext>
  )
}
