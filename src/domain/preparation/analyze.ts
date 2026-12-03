import type { Root, RootContent, Yaml } from 'mdast'
import { IMPLICIT_PART_TITLE } from '../glossary'
import { blockLinks, blockNpcs } from './blockContent'
import { toBlocks, type Report } from './blocks'
import { stripComments } from './comments'
import { inlineLinks, inlineText, toInlines } from './inline'
import type { Diagnostic, Part, Preparation, PreparationAnalysis, Scene, WikiLink } from './model'
import { parser } from './parser'
import { readProperties } from './properties'

export interface Analysis extends PreparationAnalysis {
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

/** `analyze` made total: never throws, an unreadable input becomes a diagnostic in French. */
export function safeAnalyze(markdown: string): Analysis {
  try {
    return analyze(typeof markdown === 'string' ? markdown : '')
  } catch {
    const diagnostic = { message: 'Analyse impossible : Markdown illisible' }
    return { preparation: emptyPreparation(), diagnostics: [diagnostic], outlineDiagnostics: [diagnostic] }
  }
}
