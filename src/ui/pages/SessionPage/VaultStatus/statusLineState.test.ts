import { describe, expect, it } from 'vitest'
import { statusLineState, type StatusLineInput } from './statusLineState'

const NO_NOTES = { count: 0, overdue: false }
const UP_TO_DATE: StatusLineInput = { online: true, syncError: null, signInError: null, syncing: false, signedIn: true, diagnostics: 0, notes: NO_NOTES }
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

  describe('notes waiting (story 3.15)', () => {
    it('offline, recent notes: the notes wait for the network', () => {
      expect(state({ online: false, notes: { count: 2, overdue: false } })).toEqual({
        kind: 'offline',
        tone: 'info',
        text: 'Le grimoire est hors de portée : tes notes attendent le retour du réseau.',
      })
    })

    it('offline, no note: the message of today', () => {
      expect(state({ online: false }).text).toBe('Hors ligne : tu lis la version gardée sur cet appareil.')
    })

    it('offline, an old note: the count, then the short message', () => {
      expect(state({ online: false, notes: { count: 3, overdue: true } })).toMatchObject({
        kind: 'offline',
        text: '3 notes en attente · Le grimoire est hors de portée.',
      })
      expect(state({ online: false, notes: { count: 1, overdue: true } }).text).toBe('1 note en attente · Le grimoire est hors de portée.')
    })

    it('online, an error: the count before the message, which keeps its action', () => {
      expect(state({ syncError: { kind: 'auth-expired' }, notes: { count: 1, overdue: true } })).toEqual({
        kind: 'read-error',
        tone: 'warning',
        text: '1 note en attente · Ta session Google a expiré.',
        action: 'reconnect',
      })
      expect(state({ syncError: { kind: 'not-found' }, notes: { count: 2, overdue: true } })).toMatchObject({
        text: '2 notes en attente · Dossier du vault introuvable.',
        action: 'retry',
      })
    })

    it('online, up to date: « 2 notes en attente · Grimoire à jour »', () => {
      expect(state({ notes: { count: 2, overdue: true } })).toEqual({
        kind: 'up-to-date',
        tone: 'info',
        text: '2 notes en attente · Grimoire à jour',
      })
    })

    it('online, recent notes: nothing changes', () => {
      expect(state({ notes: { count: 2, overdue: false } })).toEqual(state({}))
      expect(state({ syncError: { kind: 'forbidden' }, notes: { count: 2, overdue: false } })).toEqual(state({ syncError: { kind: 'forbidden' } }))
    })

    it('the order of the other states is unchanged', () => {
      expect(state({ online: false, syncError: { kind: 'forbidden' }, notes: { count: 1, overdue: true } }).kind).toBe('offline')
      expect(state({ syncing: true, signedIn: false, notes: { count: 1, overdue: true } })).toMatchObject({
        kind: 'refreshing',
        text: '1 note en attente · Actualisation…',
      })
    })
  })

  describe('outbox that cannot be read (story « La ligne d’état dit vrai »)', () => {
    const UNREADABLE = { count: 0, overdue: false, unreadable: true }

    it('File illisible: « L’appareil ne lit plus ses notes en attente. », warning, without count nor action', () => {
      expect(state({ notes: UNREADABLE })).toEqual({ kind: 'storage', tone: 'warning', text: 'L’appareil ne lit plus ses notes en attente.' })
    })

    it('comes before every other state, offline included', () => {
      expect(state({ online: false, notes: UNREADABLE }).kind).toBe('storage')
      expect(state({ online: false, syncError: { kind: 'forbidden' }, signInError: { kind: 'forbidden' }, syncing: true, signedIn: false, diagnostics: 2, notes: UNREADABLE })).toEqual(
        state({ notes: UNREADABLE }),
      )
    })

    it('File relue: once read, the usual state again', () => {
      expect(state({ online: false, notes: { count: 0, overdue: false, unreadable: false } }).kind).toBe('offline')
      expect(state({ notes: { count: 2, overdue: true, unreadable: false } }).text).toBe('2 notes en attente · Grimoire à jour')
    })
  })
})
