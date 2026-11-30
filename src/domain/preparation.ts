import type { Heading, Root } from 'mdast'
import { toString } from 'mdast-util-to-string'
import remarkFrontmatter from 'remark-frontmatter'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { IMPLICIT_PART_TITLE } from './glossary'

export interface Part {
  title: string
  /** True for the part created for `##` scenes found before any `#`. */
  implicit: boolean
  scenes: string[]
}

export interface Diagnostic {
  message: string
  line?: number
}

export interface Outline {
  parts: Part[]
  diagnostics: Diagnostic[]
}

const parser = unified().use(remarkParse).use(remarkFrontmatter, ['yaml'])

/** `[[Name]]` -> `Name`, `[[Name|alias]]` -> `alias`, `![[x]]` -> `x`. */
function stripWikilinks(text: string): string {
  return text.replace(/!?\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g, (_m, target: string, alias?: string) =>
    (alias ?? target).trim(),
  )
}

function headingText(heading: Heading): string {
  // Raw HTML and Obsidian `%%…%%` comments are never displayed (AD-4).
  const visible = heading.children.filter((child) => child.type !== 'html')
  const text = toString(visible).replace(/%%[\s\S]*?%%/g, '')
  return stripWikilinks(text).replace(/\s+/g, ' ').trim()
}

/**
 * Extracts the outline of a preparation (AD-4): `#` = part, `##` = scene.
 * Total function: never throws, problems are reported as diagnostics.
 */
export function extractOutline(markdown: string): Outline {
  const diagnostics: Diagnostic[] = []
  let tree: Root
  try {
    tree = parser.parse(markdown)
  } catch (error) {
    return { parts: [], diagnostics: [{ message: `Markdown illisible : ${String(error)}` }] }
  }

  const parts: Part[] = []
  for (const node of tree.children) {
    if (node.type !== 'heading' || node.depth > 2) continue
    const title = headingText(node)
    const line = node.position?.start.line
    if (node.depth === 1) {
      if (!title) diagnostics.push({ message: 'Partie sans titre', line })
      parts.push({ title, implicit: false, scenes: [] })
      continue
    }
    if (parts.length === 0) parts.push({ title: IMPLICIT_PART_TITLE, implicit: true, scenes: [] })
    const part = parts[parts.length - 1]
    if (!title) diagnostics.push({ message: 'Scène sans titre', line })
    else if (part.scenes.includes(title)) {
      diagnostics.push({ message: `Scène en double dans la partie : ${title}`, line })
    }
    part.scenes.push(title)
  }

  if (parts.length === 0) diagnostics.push({ message: 'Aucune partie ni scène (titres # ou ##)' })
  return { parts, diagnostics }
}
