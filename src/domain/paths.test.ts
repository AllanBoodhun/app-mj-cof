import { describe, expect, it } from 'vitest'
import { isMarkdownFile, pathSegments, withoutMarkdownExtension } from './paths'

describe('pathSegments', () => {
  it('splits on /, NFC, drops empty segments, keeps spaces', () => {
    expect(pathSegments('/Aventures//Port Ulysse/Séances/')).toEqual(['Aventures', 'Port Ulysse', 'Séances'])
    expect(pathSegments(' Grimoire / Repos ')).toEqual([' Grimoire ', ' Repos '])
    expect(pathSegments('')).toEqual([])
    expect(pathSegments('Se\u0301ances/Pre\u0301paration.md')).toEqual(['Séances', 'Préparation.md'])
  })
})

describe('isMarkdownFile', () => {
  it('recognizes .md whatever its case, nothing else', () => {
    expect(isMarkdownFile('Fiche.md')).toBe(true)
    expect(isMarkdownFile('Fiche.MD')).toBe(true)
    expect(isMarkdownFile('plan.pdf')).toBe(false)
    expect(isMarkdownFile('md')).toBe(false)
  })
})

describe('withoutMarkdownExtension', () => {
  it('drops .md whatever its case, without trimming', () => {
    expect(withoutMarkdownExtension('Fiche.MD')).toBe('Fiche')
    expect(withoutMarkdownExtension('Port Ulysse .md')).toBe('Port Ulysse ')
    expect(withoutMarkdownExtension('plan.pdf')).toBe('plan.pdf')
  })
})
