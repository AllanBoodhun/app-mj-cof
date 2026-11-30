import { describe, expect, it } from 'vitest'
import { IMPLICIT_PART_TITLE } from './glossary'
import { extractOutline } from './preparation'

describe('extractOutline', () => {
  it('lists parts and scenes in order, ignoring frontmatter and deeper headings', () => {
    const md = [
      '---',
      'type: preparation',
      'seance: "01"',
      '---',
      '# Acte I : *Arrivée*',
      '## La porte du [[Port Ulysse|port]]',
      '### Détails libres',
      'Du texte.',
      '## Le marché',
      '# Acte II',
      '## Le pont',
    ].join('\n')
    const outline = extractOutline(md)
    expect(outline.parts).toEqual([
      { title: 'Acte I : Arrivée', implicit: false, scenes: ['La porte du port', 'Le marché'] },
      { title: 'Acte II', implicit: false, scenes: ['Le pont'] },
    ])
    expect(outline.diagnostics).toEqual([])
  })

  it('puts scenes written before any part in an implicit part', () => {
    const outline = extractOutline('## Prologue\n\n# Partie 1\n## Scène A\n')
    expect(outline.parts).toEqual([
      { title: IMPLICIT_PART_TITLE, implicit: true, scenes: ['Prologue'] },
      { title: 'Partie 1', implicit: false, scenes: ['Scène A'] },
    ])
  })

  it('returns no part and a diagnostic when there is no heading', () => {
    const outline = extractOutline('Juste du texte.\n\n### Une sous-section')
    expect(outline.parts).toEqual([])
    expect(outline.diagnostics).toHaveLength(1)
  })

  it('reports duplicate and empty scene titles without throwing', () => {
    const outline = extractOutline('# P\n## A\n## A\n##\n')
    expect(outline.parts[0].scenes).toEqual(['A', 'A', ''])
    expect(outline.diagnostics.map((d) => d.line)).toEqual([3, 4])
  })

  it('drops Obsidian comments and raw HTML from titles', () => {
    const outline = extractOutline('# Acte <span>I</span>\n## Le pont %%piège caché%% du nord\n')
    expect(outline.parts).toEqual([{ title: 'Acte I', implicit: false, scenes: ['Le pont du nord'] }])
  })

  it('handles an empty file', () => {
    expect(extractOutline('').parts).toEqual([])
  })
})
