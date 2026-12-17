import { useMemo } from 'react'
import type { SessionApp } from '../../../app/session'
import type { Block } from '../../../domain/preparation'
import { EntityLinksContext, type EntityLinks } from '../../entityLinks'
import { APP_TITLE, DRAWER_LABELS } from '../../labels'
import { BlockList } from '../../organisms/BlockList'
import { NotesBar } from '../../organisms/NotesBar'
import { ReadingColumn } from '../../organisms/ReadingColumn'
import { SearchBar } from '../../organisms/SearchBar'
import { ThreeColumns } from '../../templates/ThreeColumns'
import { HomeScreen } from './HomeScreen'
import { OutlineColumn } from './OutlineColumn'
import { PanelColumn } from './PanelColumn'
import { SessionGate, showsGate } from './SessionGate'
import { sessionIdentity } from './sessionIdentity'
import { SessionNotices } from './SessionNotices'
import { useCardInDrawer } from './useCardInDrawer'
import { STATUS_SHEET_KEY, useEntitySheet } from './useEntitySheet'
import { useLayoutMode } from './useLayoutMode'
import { useNotesBar } from './useNotesBar'
import { usePendingNotes, withStorageDiagnostic } from './usePendingNotes'
import { useSceneScroll } from './useSceneScroll'
import { useResetOnSession } from './useResetOnSession'
import { useScreen } from './useScreen'
import { useSearch } from './useSearch'
import { useSceneState } from './useSceneState'
import { useVault } from './useVault'
import { VaultStatus } from './VaultStatus'

export interface SessionPageProps {
  app: SessionApp
}

const noop = () => {}
const renderBlocks = (blocks: readonly Block[]) => <BlockList blocks={blocks} />

/** Session screen: the cached preparation first, then a refresh from Drive. */
export function SessionPage({ app }: SessionPageProps) {
  const vault = useVault(app)
  const { readingRef, scrollToScene } = useSceneScroll()
  const { snapshot } = vault
  const screen = useScreen(app, vault.chooseSession)
  // The adventure home (story 3.8), once the cache has an adventure; otherwise the session screen, as before.
  const home = screen.screen === 'home' ? snapshot?.home : undefined
  const entitySheet = useEntitySheet(snapshot?.preparation?.cardOf)
  const { oneColumn, touch, drawers } = useLayoutMode(Boolean(snapshot?.preparation), entitySheet.sheet !== null)
  // Ctrl+K: only over a preparation, whose result opens in the panel like a link of the text; never on the home.
  const openCard = useCardInDrawer(oneColumn, drawers, entitySheet)
  const search = useSearch(openCard, Boolean(snapshot?.preparation) && !home)
  // Adventure and `NN` of the session shown: the open card and the reading both follow it.
  const session = sessionIdentity(snapshot?.preparation)
  const scenes = useSceneState(app, snapshot?.preparation, readingRef, session, !home)
  const notesBar = useNotesBar(app, snapshot?.preparation, scenes.playingScene, scenes.role, !touch)
  const notes = usePendingNotes(app, scenes.role)
  const resolveLink = snapshot?.preparation?.resolveLink
  const links = useMemo<EntityLinks | null>(() => (resolveLink ? { resolve: resolveLink, open: openCard } : null), [resolveLink, openCard])

  useResetOnSession(session, entitySheet.reset)

  if (!snapshot || showsGate(vault)) return <SessionGate vault={vault} />

  const shown = withStorageDiagnostic(snapshot, notes.storageRefused)
  // Out of `EntityLinksContext`: the links of the home are plain text; no notes bar, panel nor Ctrl+K.
  if (home) {
    const onLaunch = (number: number) => void screen.launch(number)
    return <HomeScreen home={home} snapshot={shown} vault={vault} notes={notes} role={scenes.role} onLaunch={onLaunch} renderBlocks={renderBlocks} />
  }

  const preparation = snapshot.preparation

  return (
    <EntityLinksContext value={links}>
      <ThreeColumns
        title={APP_TITLE}
        readingRef={readingRef}
        oneColumn={oneColumn}
        drawer={drawers.drawer}
        onToggleDrawer={drawers.toggle}
        onCloseDrawer={search.isOpen ? noop : drawers.close}
        drawerLabels={DRAWER_LABELS}
        outline={
          preparation && (
            <OutlineColumn
              preparation={preparation}
              snapshot={snapshot}
              onChooseSession={drawers.closing((number: number) => void vault.chooseSession(number))}
              onSelectScene={drawers.closing(scrollToScene)}
              scenes={scenes}
              vault={vault}
              onHome={drawers.closing(screen.goHome)}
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
              onDetails={(button) => openCard(STATUS_SHEET_KEY, button)}
              onSearch={touch ? search.show : undefined}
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
        readingFooter={!touch && notesBar && <NotesBar {...notesBar} />}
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
