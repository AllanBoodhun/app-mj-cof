import type { Yaml } from 'mdast'
import { toBlocks } from './blocks'
import { stripComments } from './comments'
import { toInlines } from './inline'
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

/** Reads a sheet without diagnostics: a sheet is not checked against AD-5. Never throws. */
export function analyzeSheet(markdown: string): SheetContent {
  try {
    const text = typeof markdown === 'string' ? markdown : ''
    // Properties from the raw text: `%%` in a value (`50%% de chances`) is no comment.
    const yaml = parser.parse(text).children.find((node): node is Yaml => node.type === 'yaml')
    const end = yaml?.position?.end.offset
    const nodes = parser.parse(stripComments(end === undefined ? text : text.slice(end))).children
    const title = nodes.find((node) => node.type === 'heading' && node.depth === 1)
    const body = nodes.filter((node) => node.type !== 'yaml' && node !== title)
    // `##` and deeper become sub-headings: a sheet has no parts nor scenes.
    return { properties: parseProperties(yaml, () => undefined) ?? {}, blocks: toBlocks(body, () => undefined) }
  } catch {
    return { properties: {}, blocks: [] }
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
