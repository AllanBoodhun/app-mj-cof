import type { Heading, RootContent, Yaml } from 'mdast'
import { sameName } from '../names'
import { toBlocks } from './blocks'
import { stripComments } from './comments'
import { inlineText, toInlines } from './inline'
import type { Block, Inline } from './model'
import { parser } from './parser'
import { parseProperties } from './properties'

/** What the app shows of a sheet (character, place, faction). */
export interface SheetContent {
  /** YAML properties as read, without any key check: empty when missing or unreadable. */
  properties: Record<string, unknown>
  /** Body of the sheet, without its properties nor its first `#` title, comments removed. */
  blocks: Block[]
}

/** Properties of a sheet, read on the raw text, and the nodes of its body, comments removed. */
function parseSheet(markdown: string): { yaml?: Yaml; nodes: RootContent[] } {
  const text = typeof markdown === 'string' ? markdown : ''
  // Properties from the raw text: `%%` in a value (`50%% de chances`) is no comment.
  const yaml = parser.parse(text).children.find((node): node is Yaml => node.type === 'yaml')
  const end = yaml?.position?.end.offset
  return { yaml, nodes: parser.parse(stripComments(end === undefined ? text : text.slice(end))).children }
}

/** Reads a sheet without diagnostics: a sheet is not checked against AD-5. Never throws. */
export function analyzeSheet(markdown: string): SheetContent {
  try {
    const { yaml, nodes } = parseSheet(markdown)
    const title = nodes.find((node) => node.type === 'heading' && node.depth === 1)
    const body = nodes.filter((node) => node.type !== 'yaml' && node !== title)
    // `##` and deeper become sub-headings: a sheet has no parts nor scenes.
    return { properties: parseProperties(yaml, () => undefined) ?? {}, blocks: toBlocks(body, () => undefined) }
  } catch {
    return { properties: {}, blocks: [] }
  }
}

/** A `#` or `##` title: where a section of a sheet ends. */
const isSectionEnd = (node: RootContent): node is Heading => node.type === 'heading' && node.depth <= 2

/**
 * Blocks of the `##` section of a sheet titled `title` (compared as file names), up
 * to the next `#` or `##`; its `###` become sub-headings. Empty when the section is
 * missing or empty. Never throws.
 */
export function sheetSection(markdown: string, title: string): Block[] {
  try {
    const { nodes } = parseSheet(markdown)
    const start = nodes.findIndex(
      (node) => isSectionEnd(node) && node.depth === 2 && sameName(inlineText(toInlines(node.children)), title),
    )
    if (start < 0) return []
    const end = nodes.findIndex((node, index) => index > start && isSectionEnd(node))
    return toBlocks(nodes.slice(start + 1, end < 0 ? undefined : end), () => undefined)
  } catch {
    return []
  }
}

/** Text of a property value: a list is joined with commas, `[[X]]` written without quotes is read back as a link. */
function propertyText(value: unknown, nested = false): string {
  if (value === null || value === undefined) return ''
  if (Array.isArray(value)) {
    // Unquoted `[[X]]` is a YAML list holding a list: `[["X"]]`.
    if (nested && value.length === 1 && typeof value[0] === 'string' && value[0].trim()) return `[[${value[0].trim()}]]`
    return value.map((item) => propertyText(item, true)).filter(Boolean).join(', ')
  }
  if (typeof value === 'object') return ''
  return String(value).replace(/\s+/g, ' ').trim()
}

/** A property value as inline text with its `[[…]]` links, or an empty list when it is blank. */
export function propertyInlines(value: unknown): Inline[] {
  const text = propertyText(value)
  return text ? toInlines([{ type: 'text', value: text }]) : []
}
