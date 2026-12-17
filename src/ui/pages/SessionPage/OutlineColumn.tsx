import type { OpenedPreparation, VaultSnapshot } from '../../../app/session'
import { missingSessionLabel, preparationMetaLabel, sessionLabel } from '../../labels'
import { SessionPicker } from '../../molecules/SessionPicker'
import { SessionOutline } from '../../organisms/SessionOutline'
import type { useSceneState } from './useSceneState'
import type { VaultState } from './useVault'

type SceneState = ReturnType<typeof useSceneState>

export interface OutlineColumnProps {
  preparation: OpenedPreparation
  snapshot: VaultSnapshot
  onChooseSession: (number: number) => void
  onSelectScene: (number: number) => void
  onHome: () => void
  scenes: Pick<SceneState, 'statusOf' | 'playingRank'>
  vault: VaultState
}

/** The outline of the session shown: its picker, its missing-session notice, its scenes (AD-10). */
export function OutlineColumn({ preparation, snapshot, onChooseSession, onSelectScene, onHome, scenes, vault }: OutlineColumnProps) {
  return (
    <SessionOutline
      heading={sessionLabel(preparation.sessionNumber, preparation.sessionTitle)}
      picker={
        <SessionPicker
          number={preparation.sessionNumber}
          title={preparation.sessionTitle}
          sessions={snapshot.sessions}
          onChoose={onChooseSession}
        />
      }
      notice={snapshot.missingSession === null ? undefined : missingSessionLabel(snapshot.missingSession)}
      meta={preparationMetaLabel(preparation.adventure)}
      parts={preparation.content.parts}
      onSelectScene={onSelectScene}
      statusOf={scenes.statusOf}
      playingRank={scenes.playingRank}
      refresh={vault.signedIn ? { ...vault.refresh, onReconnect: vault.signIn, reconnecting: vault.signingIn } : undefined}
      onHome={onHome}
    />
  )
}
