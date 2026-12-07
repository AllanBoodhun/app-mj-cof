import type { PhrasingContent } from 'mdast'
import type { Inline, WikiLink } from './model'

const WIKILINK = /(!?)\[\[([^\]\n]*)\]\]/g
const SAFE_PROTOCOLS = new Set(['https:', 'mailto:'])

/** Splits plain text into text and `[[…]]` nodes. */
function splitWikilinks(value: string): Inline[] {
  const out: Inline[] = []
  let last = 0
  for (const match of value.matchAll(WIKILINK)) {
    const [whole, bang, inner] = match
    const bar = inner.indexOf('|')
    const target = (bar === -1 ? inner : inner.slice(0, bar)).trim()
    if (!target) continue
    const alias = bar === -1 ? '' : inner.slice(bar + 1).trim()
    const start = match.index
    if (start > last) out.push({ type: 'text', value: value.slice(last, start) })
    const link: WikiLink = { type: 'wikiLink', target, embed: bang === '!' }
    if (alias) link.alias = alias
    out.push(link)
    last = start + whole.length
  }
  if (last < value.length) out.push({ type: 'text', value: value.slice(last) })
  return out
}

function isSafeUrl(url: string): boolean {
  try {
    return SAFE_PROTOCOLS.has(new URL(url).protocol)
  } catch {
    return false
  }
}

/** Merges adjacent text nodes so that wikilinks split across mdast nodes are still found. */
function mergeTexts(nodes: Inline[]): Inline[] {
  const out: Inline[] = []
  for (const node of nodes) {
    const previous = out[out.length - 1]
    if (node.type === 'text' && previous?.type === 'text') previous.value += node.value
    else out.push(node)
  }
  return out
}

function convert(node: PhrasingContent): Inline[] {
  switch (node.type) {
    case 'text':
      return [{ type: 'text', value: node.value }]
    case 'strong':
      return [{ type: 'strong', children: toInlines(node.children) }]
    case 'emphasis':
      return [{ type: 'emphasis', children: toInlines(node.children) }]
    case 'delete':
      return node.children.flatMap(convert)
    case 'inlineCode':
      return [{ type: 'inlineCode', value: node.value }]
    case 'break':
      return [{ type: 'break' }]
    case 'link':
      if (isSafeUrl(node.url)) {
        return [{ type: 'externalLink', href: node.url, children: toInlines(node.children) }]
      }
      return node.children.flatMap(convert)
    case 'linkReference':
      return node.children.flatMap(convert)
    case 'image':
    case 'imageReference':
      // Never load an image: keep its alternative text only.
      return node.alt ? [{ type: 'text', value: node.alt }] : []
    default:
      // Raw HTML, footnote references and anything unknown are dropped.
      return []
  }
}

/** Converts mdast phrasing content to the whitelisted inline model. */
export function toInlines(nodes: readonly PhrasingContent[]): Inline[] {
  const merged = mergeTexts(nodes.flatMap(convert))
  return merged.flatMap((node) => (node.type === 'text' ? splitWikilinks(node.value) : [node]))
}

/** How a wikilink reads in plain text. */
export type ShowLink = (link: WikiLink) => string

/** A wikilink as the reading writes it: its alias, otherwise its target. */
const aliasOrTarget: ShowLink = (link) => link.alias ?? link.target

/** Plain text of inlines: a wikilink shows as `showLink` writes it (by default as the reading writes it). */
export function inlineTextWith(nodes: readonly Inline[], showLink: ShowLink = aliasOrTarget): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text':
        case 'inlineCode':
          return node.value
        case 'break':
          return '\n'
        case 'wikiLink':
          return showLink(node)
        default:
          return inlineTextWith(node.children, showLink)
      }
    })
    .join('')
}

/** Plain text of inlines, as the reading writes it: a wikilink shows its alias, otherwise its target. */
export const inlineText = (nodes: readonly Inline[]): string => inlineTextWith(nodes, aliasOrTarget)

/** Every wikilink of the inlines, in order. */
export function inlineLinks(nodes: readonly Inline[]): WikiLink[] {
  return nodes.flatMap((node) => {
    if (node.type === 'wikiLink') return [node]
    if ('children' in node) return inlineLinks(node.children)
    return []
  })
}
