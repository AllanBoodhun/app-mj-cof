import { describe, expect, it } from 'vitest'
import { inlineText, sheetSection, type Block } from '../preparation'

/** Kind and plain text of each block, list items joined by « / ». */
const summary = (blocks: Block[]): string[] =>
  blocks.map((block) => {
    if (block.type === 'paragraph' || block.type === 'subheading') return `${block.type}: ${inlineText(block.children)}`
    if (block.type === 'list') return `list: ${block.items.map((item) => summary(item.blocks).join(' ')).join(' / ')}`
    return block.type
  })

const ADVENTURE = `---
type: aventure
---

# La Crypte

Présentation.

## Dernier événement

Le groupe a rencontré le [[Gardien de cendre|Gardien]]. %%secret%%

## Fils en suspens

- Qui a payé [[Grimm Forgeval]] ?

### Accroches

Le **village** attend.

## Autre section

Hors du bloc.
`

describe('sheetSection (story 3.8)', () => {
  it('reads a `##` section up to the next `##`, without its comments', () => {
    const blocks = sheetSection(ADVENTURE, 'Dernier événement')
    expect(summary(blocks)).toEqual(['paragraph: Le groupe a rencontré le Gardien.'])
  })

  it('Sous-titres: a `###` stays in the section, as a sub-heading', () => {
    expect(summary(sheetSection(ADVENTURE, 'Fils en suspens'))).toEqual([
      'list: paragraph: Qui a payé Grimm Forgeval ?',
      'subheading: Accroches',
      'paragraph: Le village attend.',
    ])
  })

  it('compares the title as a file name: case and spaces do not count', () => {
    expect(sheetSection(ADVENTURE, ' dernier ÉVÉNEMENT ')).toHaveLength(1)
  })

  it('ends at a `#` title as well', () => {
    expect(summary(sheetSection('## A\n\nun\n\n# B\n\ndeux', 'A'))).toEqual(['paragraph: un'])
  })

  it('Section absente ou vide: no block', () => {
    expect(sheetSection(ADVENTURE, 'Personnages')).toEqual([])
    expect(sheetSection('## Dernier événement\n\n## Fils en suspens\n\n- a', 'Dernier événement')).toEqual([])
    expect(sheetSection('### Dernier événement\n\ntexte', 'Dernier événement')).toEqual([])
    expect(sheetSection('', 'Dernier événement')).toEqual([])
  })
})
