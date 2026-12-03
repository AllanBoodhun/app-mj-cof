import { describe, expect, it } from 'vitest'
import { VaultError } from '../ports'
import { toErrorState } from './errorState'

describe('toErrorState', () => {
  it('keeps the kind and detail of a typed error, whatever the fallback', () => {
    expect(toErrorState(new VaultError('rate-limited', 'x'), 'forbidden')).toEqual({ kind: 'rate-limited', detail: 'x' })
    expect(toErrorState(new VaultError('rate-limited', 'x'), 'offline')).toEqual({ kind: 'rate-limited', detail: 'x' })
  })

  it('gives an unknown sign-in failure the forbidden fallback', () => {
    expect(toErrorState(new Error('boom'), 'forbidden')).toEqual({ kind: 'forbidden', detail: 'Error: boom' })
  })

  it('gives an unknown sync failure the offline fallback', () => {
    expect(toErrorState('boom', 'offline')).toEqual({ kind: 'offline', detail: 'boom' })
  })
})
