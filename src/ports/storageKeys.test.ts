import { describe, expect, it } from 'vitest'
import * as keys from './storageKeys'

describe('storage keys', () => {
  it('keeps every name written by the previous versions, byte for byte', () => {
    expect(keys.CACHE_DATABASE_NAME).toBe('cof-mj-v2')
    expect(keys.CACHE_DATABASE_PREFIX).toBe('cof-mj-v')
    expect(keys.CACHE_FORMAT_VERSION).toBe(2)
    expect(keys.CACHE_ROOT_ID_KEY).toBe('rootId')
    expect(keys.CACHE_META_PREFIX).toBe('x:')
    expect(keys.LOCAL_STATE_PREFIX).toBe('cof-mj:')
    expect(keys.CHOSEN_ROOT_FOLDER).toBe('vault-root')
    expect(keys.currentSessionKey("La Crypte d'Essai")).toBe("current-session:La Crypte d'Essai")
    expect(keys.playingSceneKey('Port Ulysse', 5)).toBe('playing-scene:Port Ulysse:5')
    expect(keys.LEAD_LOCK).toBe('cof-mj:lead')
    expect(keys.SYNC_DIAGNOSTICS_KEY).toBe('sync-diagnostics')
    expect(keys.SCOPE_FOLDERS_KEY).toBe('scope-folders')
    expect(keys.CHANGES_TOKEN_KEY).toBe('changes-token')
    expect(keys.NOTE_OUTBOX_DATABASE).toBe('cof-mj-notes')
    expect(keys.TAB_SCREEN_KEY).toBe('tab-screen')
  })
})
