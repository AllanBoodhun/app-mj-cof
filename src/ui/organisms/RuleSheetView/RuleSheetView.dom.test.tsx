// @vitest-environment happy-dom
import { act, createRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { RuleCard } from '../../../app/session'
import type { Block } from '../../../domain/preparation'
import { BACK_TO_LIST_LABEL, HOUSE_RULE_LABEL, NO_RULE_SOURCE_LABEL } from '../../labels'
import { RuleSheetView } from './RuleSheetView'

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

let root: Root | null = null
afterEach(() => {
  if (root) act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const BODY: Block[] = [{ type: 'paragraph', children: [{ type: 'text', value: 'Un personnage surpris ne peut pas agir.' }] }]
const card = (source?: string, blocks: Block[] = BODY): RuleCard => ({ key: '\u0000regle/attaque surprise', name: 'Attaque surprise', ...(source ? { source } : {}), blocks })

function mountCard(rule: RuleCard) {
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const close = vi.fn<() => void>()
  const backRef = createRef<HTMLButtonElement>()
  const renderBlocks = (blocks: readonly Block[]) => <p data-blocks={blocks.length}>corps</p>
  act(() => root?.render(<RuleSheetView card={rule} onClose={close} backRef={backRef} renderBlocks={renderBlocks} />))
  return { container, close, backRef }
}

describe('RuleSheetView (story 2.9)', () => {
  it('shows « ← », the title, the source just under it, then the text', () => {
    const { container, close, backRef } = mountCard(card('COF p. 221'))
    const article = container.querySelector('article')
    const title = article?.querySelector('h2')
    expect(article?.getAttribute('aria-labelledby')).toBe(title?.id)
    expect(title?.textContent).toBe('Attaque surprise')
    expect(title?.nextElementSibling?.textContent).toBe('COF p. 221')
    expect(container.querySelector('[data-blocks="1"]')?.textContent).toBe('corps')
    expect(backRef.current?.getAttribute('aria-label')).toBe(BACK_TO_LIST_LABEL)
    act(() => backRef.current?.click())
    expect(close).toHaveBeenCalledOnce()
  })

  it('« maison » reads « Règle maison », no source reads « Source non indiquée »; no text, no body', () => {
    expect(mountCard(card('maison')).container.querySelector('h2')?.nextElementSibling?.textContent).toBe(HOUSE_RULE_LABEL)
    act(() => root?.unmount())
    const { container } = mountCard(card(undefined, []))
    expect(container.querySelector('h2')?.nextElementSibling?.textContent).toBe(NO_RULE_SOURCE_LABEL)
    expect(container.querySelector('[data-blocks]')).toBeNull()
  })
})
