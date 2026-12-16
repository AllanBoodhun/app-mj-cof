import { describe, expect, it } from 'vitest'
import { bannerRules } from './sceneRules'

describe('bannerRules', () => {
  it('scene played being read: no « Jouer », no reminder', () => {
    expect(bannerRules(2, 2)).toEqual({ canPlay: false, away: false })
  })

  it('reading elsewhere: « Jouer » and the reminder', () => {
    expect(bannerRules(1, 2)).toEqual({ canPlay: true, away: true })
  })

  it('reading the preamble while a scene is played: reminder, no « Jouer »', () => {
    expect(bannerRules(null, 2)).toEqual({ canPlay: false, away: true })
  })

  it('no scene played: « Jouer » on the scene read, never the reminder', () => {
    expect(bannerRules(1, null)).toEqual({ canPlay: true, away: false })
    expect(bannerRules(null, null)).toEqual({ canPlay: false, away: false })
  })

  it('deduced scene being read: « Jouer » stays offered, no reminder', () => {
    expect(bannerRules(2, 2, true)).toEqual({ canPlay: true, away: false })
    expect(bannerRules(1, 2, true)).toEqual({ canPlay: true, away: true })
    expect(bannerRules(null, 2, true)).toEqual({ canPlay: false, away: true })
  })
})
