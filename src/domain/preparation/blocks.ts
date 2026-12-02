import type { Blockquote, RootContent } from 'mdast'
import { CALLOUT_KINDS, GENERIC_CALLOUT_KIND, type CalloutKind } from '../glossary'
import { entityKey } from '../names'
import { inlineLinks, inlineText, toInlines } from './inline'
import type { Block, Callout, Diagnostic, Inline, Npc, WikiLink } from './model'

export type Report = (diagnostic: Diagnostic) => void

const CALLOUT_HEADER = /^\[!([^\]\n]*)\]([+-]?)[ \t]*/

function calloutKind(rawKind: string): Callout['kind'] {
  const key = entityKey(rawKind)
  return (CALLOUT_KINDS as readonly string[]).includes(key) ? (key as CalloutKind) : GENERIC_CALLOUT_KIND
}

/** Splits inlines at the first line end: [first line, rest]. */
function splitFirstLine(inlines: Inline[]): [Inline[], Inline[]] {
  for (let i = 0; i < inlines.length; i++) {
    const node = inlines[i]
    if (node.type === 'break') return [inlines.slice(0, i), inlines.slice(i + 1)]
    if (node.type !== 'text') continue
    const at = node.value.indexOf('\n')
    if (at === -1) continue
    const head = node.value.slice(0, at)
    const tail = node.value.slice(at + 1)
    const before: Inline[] = [...inlines.slice(0, i), ...(head ? [{ type: 'text' as const, value: head }] : [])]
    const after: Inline[] = [...(tail ? [{ type: 'text' as const, value: tail }] : []), ...inlines.slice(i + 1)]
    return [before, after]
  }
  return [inlines, []]
}

function trimInlines(inlines: Inline[]): Inline[] {
  const out = inlines.map((node) => ({ ...node }))
  const first = out[0]
  if (first?.type === 'text') first.value = first.value.trimStart()
  const last = out[out.length - 1]
  if (last?.type === 'text') last.value = last.value.trimEnd()
  return out.filter((node) => node.type !== 'text' || node.value !== '')
}

/** Reads a blockquote as a callout, or returns null when it is a plain quote. */
function toCallout(node: Blockquote, report: Report, nested: boolean): Callout | null {
  const [first, ...others] = node.children
  if (first?.type !== 'paragraph') return null
  const inlines = toInlines(first.children)
  const head = inlines[0]
  if (head?.type !== 'text') return null
  const match = CALLOUT_HEADER.exec(head.value)
  if (!match) return null

  const rawKind = match[1].trim()
  const line = node.position?.start.line
  const kind = calloutKind(rawKind)
  // Only the outermost callout gives the type (AD-4): no diagnostic for a nested one.
  if (kind === GENERIC_CALLOUT_KIND && !nested) {
    report({ message: `Encadré de type inconnu : ${rawKind || '(vide)'}`, line })
  }
  const rest = [{ type: 'text' as const, value: head.value.slice(match[0].length) }, ...inlines.slice(1)]
  const [title, body] = splitFirstLine(rest)
  const bodyInlines = trimInlines(body)
  const blocks: Block[] = bodyInlines.length > 0 ? [{ type: 'paragraph', children: bodyInlines }] : []
  blocks.push(...toBlocks(others, report, true))
  const folded = match[2] === '-' ? true : match[2] === '+' ? false : null
  return { type: 'callout', kind, rawKind, title: trimInlines(title), folded, blocks, line }
}

function toBlock(node: RootContent, report: Report, nested: boolean): Block[] {
  switch (node.type) {
    case 'paragraph': {
      const children = toInlines(node.children)
      return children.length > 0 ? [{ type: 'paragraph', children }] : []
    }
    case 'heading':
      // `#` and `##` are structure; they only reach here when nested (e.g. in a quote).
      return [{ type: 'subheading', depth: node.depth, children: toInlines(node.children), line: node.position?.start.line }]
    case 'list':
      return [
        {
          type: 'list',
          ordered: node.ordered ?? false,
          start: node.ordered ? (node.start ?? 1) : null,
          items: node.children.map((item) => ({
            checked: item.checked ?? null,
            blocks: toBlocks(item.children, report, nested),
          })),
        },
      ]
    case 'table':
      return [
        {
          type: 'table',
          align: (node.align ?? []).map((a) => a ?? null),
          rows: node.children.map((row) => row.children.map((cell) => toInlines(cell.children))),
        },
      ]
    case 'code':
      return [{ type: 'code', lang: node.lang ?? null, value: node.value }]
    case 'thematicBreak':
      return [{ type: 'thematicBreak' }]
    case 'blockquote': {
      const callout = toCallout(node, report, nested)
      return [callout ?? { type: 'quote', blocks: toBlocks(node.children, report, nested) }]
    }
    default:
      // Raw HTML, YAML, definitions and footnote definitions are never displayed.
      return []
  }
}

/**
 * Converts mdast block content to the whitelisted block model.
 * `nested` is true inside a callout, whose type is the only one that counts.
 */
export function toBlocks(nodes: readonly RootContent[], report: Report, nested = false): Block[] {
  return nodes.flatMap((node) => toBlock(node, report, nested))
}

/** Every wikilink of the blocks, in reading order. */
export function blockLinks(blocks: readonly Block[]): WikiLink[] {
  return blocks.flatMap((block): WikiLink[] => {
    switch (block.type) {
      case 'paragraph':
      case 'subheading':
        return inlineLinks(block.children)
      case 'list':
        return block.items.flatMap((item) => blockLinks(item.blocks))
      case 'table':
        return block.rows.flatMap((row) => row.flatMap(inlineLinks))
      case 'quote':
        return blockLinks(block.blocks)
      case 'callout':
        return [...inlineLinks(block.title), ...blockLinks(block.blocks)]
      default:
        return []
    }
  })
}

function firstLine(blocks: readonly Block[]): string {
  for (const block of blocks) {
    let text = ''
    if (block.type === 'paragraph' || block.type === 'subheading') text = inlineText(block.children)
    else if (block.type === 'list') text = firstLine(block.items.flatMap((item) => item.blocks))
    else if (block.type === 'quote' || block.type === 'callout') text = firstLine(block.blocks)
    const line = text.split('\n').find((l) => l.trim() !== '')
    if (line) return line.replace(/\s+/g, ' ').trim()
  }
  return ''
}

/**
 * Characters of the `pnj` callouts of the blocks. Only the outermost callout
 * gives a type (AD-4), so callouts nested in another callout are not read.
 */
export function blockNpcs(blocks: readonly Block[], report: Report): Npc[] {
  return blocks.flatMap((block): Npc[] => {
    switch (block.type) {
      case 'list':
        return block.items.flatMap((item) => blockNpcs(item.blocks, report))
      case 'quote':
        return blockNpcs(block.blocks, report)
      case 'callout': {
        if (block.kind !== 'pnj') return []
        const name = inlineText(block.title).replace(/\s+/g, ' ').trim()
        if (!name) {
          report({ message: 'Encadré pnj sans nom', line: block.line })
          return []
        }
        return [{ name, key: entityKey(name), summary: firstLine(block.blocks), blocks: block.blocks, line: block.line }]
      }
      default:
        return []
    }
  })
}
