import type { Root, RootContent, Yaml } from 'mdast'
import remarkFrontmatter from 'remark-frontmatter'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { IMPLICIT_PART_TITLE } from './glossary'
import { blockLinks, blockNpcs, toBlocks, type Report } from './preparation/blocks'
import { stripComments } from './preparation/comments'
import { inlineLinks, inlineText, toInlines } from './preparation/inline'
import type { Block, Diagnostic, Inline, Part, Preparation, PreparationAnalysis, Scene, WikiLink } from './preparation/model'
import { parseProperties, readProperties } from './preparation/properties'

export type * from './preparation/model'
/** Plain text of inlines: a wikilink shows its alias, otherwise its target. */
export { inlineText } from './preparation/inline'

/** Outline of a preparation: what the session screen of the first lot shows. */
export interface OutlinePart {
  title: string
  /** True for the part created for `##` scenes found before any `#`. */
  implicit: boolean
  scenes: string[]
}

export interface Outline {
  parts: OutlinePart[]
  diagnostics: Diagnostic[]
}

const parser = unified().use(remarkParse).use(remarkFrontmatter, ['yaml']).use(remarkGfm)

interface Analysis extends PreparationAnalysis {
  /** Diagnostics about the `#` / `##` structure only. */
  outlineDiagnostics: Diagnostic[]
}

function emptyPreparation(): Preparation {
  return { properties: {}, preamble: [], parts: [], links: [], npcs: [] }
}

function analyze(markdown: string): Analysis {
  const outlineDiagnostics: Diagnostic[] = []
  const otherDiagnostics: Diagnostic[] = []
  const reportOutline: Report = (d) => outlineDiagnostics.push(d)
  const report: Report = (d) => otherDiagnostics.push(d)

  const tree: Root = parser.parse(stripComments(markdown))
  const nodes = tree.children
  const yaml = nodes.find((node): node is Yaml => node.type === 'yaml')
  const properties = readProperties(yaml, report)

  // Group top-level nodes by `#` and `##` headings (AD-4).
  const preambleNodes: RootContent[] = []
  const parts: Part[] = []
  let target: RootContent[] = preambleNodes
  const sceneNodes = new Map<Scene, RootContent[]>()
  const partNodes = new Map<Part, RootContent[]>()
  const partTitleLinks = new Map<Part, WikiLink[]>()
  let sceneCount = 0

  for (const node of nodes) {
    if (node.type !== 'heading' || node.depth > 2) {
      target.push(node)
      continue
    }
    const title = inlineText(toInlines(node.children)).replace(/\s+/g, ' ').trim()
    const line = node.position?.start.line
    if (node.depth === 1) {
      if (!title) reportOutline({ message: 'Partie sans titre', line })
      const part: Part = { title, implicit: false, line, blocks: [], scenes: [] }
      parts.push(part)
      partTitleLinks.set(part, inlineLinks(toInlines(node.children)))
      target = []
      partNodes.set(part, target)
      continue
    }
    if (parts.length === 0) {
      const implicit: Part = { title: IMPLICIT_PART_TITLE, implicit: true, blocks: [], scenes: [] }
      parts.push(implicit)
      partNodes.set(implicit, [])
    }
    const part = parts[parts.length - 1]
    if (!title) reportOutline({ message: 'Scène sans titre', line })
    else if (part.scenes.some((scene) => scene.title === title)) {
      reportOutline({ message: `Scène en double dans la partie : ${title}`, line })
    }
    // Links written in the scene title belong to the scene.
    sceneCount += 1
    const scene: Scene = { title, number: sceneCount, line, blocks: [], links: inlineLinks(toInlines(node.children)), npcs: [] }
    part.scenes.push(scene)
    target = []
    sceneNodes.set(scene, target)
  }
  if (parts.length === 0) reportOutline({ message: 'Aucune partie ni scène (titres # ou ##)' })

  // Convert contents in reading order so that diagnostics follow the file.
  const preparation: Preparation = { ...emptyPreparation(), properties }
  preparation.preamble = toBlocks(preambleNodes, report)
  preparation.links.push(...blockLinks(preparation.preamble))
  preparation.npcs.push(...blockNpcs(preparation.preamble, report))
  for (const part of parts) {
    preparation.links.push(...(partTitleLinks.get(part) ?? []))
    part.blocks = toBlocks(partNodes.get(part) ?? [], report)
    preparation.links.push(...blockLinks(part.blocks))
    preparation.npcs.push(...blockNpcs(part.blocks, report))
    for (const scene of part.scenes) {
      scene.blocks = toBlocks(sceneNodes.get(scene) ?? [], report)
      scene.links.push(...blockLinks(scene.blocks))
      scene.npcs = blockNpcs(scene.blocks, report)
      preparation.links.push(...scene.links)
      preparation.npcs.push(...scene.npcs)
    }
  }
  preparation.parts = parts

  const diagnostics = [...outlineDiagnostics, ...otherDiagnostics].sort(
    (a, b) => (a.line ?? 0) - (b.line ?? 0),
  )
  return { preparation, diagnostics, outlineDiagnostics }
}

function safeAnalyze(markdown: string): Analysis {
  try {
    return analyze(typeof markdown === 'string' ? markdown : '')
  } catch {
    const diagnostic = { message: 'Analyse impossible : Markdown illisible' }
    return { preparation: emptyPreparation(), diagnostics: [diagnostic], outlineDiagnostics: [diagnostic] }
  }
}

/**
 * Analyses a `Préparation.md` into the domain model (AD-4, AD-5, AD-6).
 * Total function: never throws, every problem becomes a diagnostic in French.
 */
export function analyzePreparation(markdown: string): PreparationAnalysis {
  const { preparation, diagnostics } = safeAnalyze(markdown)
  return { preparation, diagnostics }
}

function toOutline({ preparation, outlineDiagnostics }: Analysis): Outline {
  return {
    parts: preparation.parts.map((part) => ({
      title: part.title,
      implicit: part.implicit,
      scenes: part.scenes.map((scene) => scene.title),
    })),
    diagnostics: outlineDiagnostics,
  }
}

/**
 * Outline of a preparation (AD-4): `#` = part, `##` = scene, with the
 * diagnostics about that structure only. A projection of `analyzePreparation`.
 */
export function extractOutline(markdown: string): Outline {
  return toOutline(safeAnalyze(markdown))
}

/** `analyzePreparation` and `extractOutline` from a single parse. */
export function analyzePreparationWithOutline(markdown: string): { analysis: PreparationAnalysis; outline: Outline } {
  const result = safeAnalyze(markdown)
  return { analysis: { preparation: result.preparation, diagnostics: result.diagnostics }, outline: toOutline(result) }
}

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
