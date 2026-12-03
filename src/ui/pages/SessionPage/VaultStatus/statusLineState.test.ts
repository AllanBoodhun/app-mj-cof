import { describe, expect, it } from 'vitest'
import { statusLineState, type StatusLineInput } from './statusLineState'

const UP_TO_DATE: StatusLineInput = { online: true, syncError: null, signInError: null, syncing: false, signedIn: true, diagnostics: 0 }
const state = (input: Partial<StatusLineInput>) => statusLineState({ ...UP_TO_DATE, ...input })

describe('statusLineState', () => {
  it('nothing to say: « Grimoire à jour », without action', () => {
    expect(state({})).toEqual({ kind: 'up-to-date', tone: 'info', text: 'Grimoire à jour' })
  })

  it('diagnostics: « 1 point à vérifier », « N points à vérifier »', () => {
    expect(state({ diagnostics: 1 })).toMatchObject({ kind: 'diagnostics', text: '1 point à vérifier' })
    expect(state({ diagnostics: 3 })).toMatchObject({ kind: 'diagnostics', text: '3 points à vérifier' })
  })

  it('signed out: « Se connecter », before the diagnostics', () => {
    expect(state({ signedIn: false, diagnostics: 2 })).toMatchObject({ kind: 'signed-out', action: 'sign-in' })
  })

  it('refreshing: « Actualisation… », before signed out', () => {
    expect(state({ syncing: true, signedIn: false })).toMatchObject({ kind: 'refreshing', text: 'Actualisation…' })
    expect(state({ syncing: true }).action).toBeUndefined()
  })

  it('sign-in error: « Se reconnecter », before refreshing', () => {
    expect(state({ signInError: { kind: 'forbidden' }, syncing: true })).toMatchObject({
      kind: 'sign-in-error',
      tone: 'warning',
      action: 'reconnect',
    })
  })

  it('read error: « Se reconnecter » when only a new sign-in helps, else « Réessayer »', () => {
    expect(state({ syncError: { kind: 'forbidden' }, signInError: { kind: 'forbidden' } })).toMatchObject({
      kind: 'read-error',
      tone: 'warning',
      text: 'Google refuse l’accès au dossier.',
      action: 'reconnect',
    })
    expect(state({ syncError: { kind: 'auth-expired' } }).action).toBe('reconnect')
    expect(state({ syncError: { kind: 'rate-limited' } }).action).toBe('retry')
    expect(state({ syncError: { kind: 'not-found' } }).action).toBe('retry')
  })

  it('offline comes first', () => {
    expect(state({ online: false, syncError: { kind: 'forbidden' }, syncing: true, signedIn: false, diagnostics: 4 })).toMatchObject({
      kind: 'offline',
      text: 'Hors ligne : tu lis la version gardée sur cet appareil.',
    })
    expect(state({ online: false }).action).toBeUndefined()
  })
})
