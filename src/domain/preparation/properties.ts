import type { Yaml } from 'mdast'
import { parseDocument } from 'yaml'
import { PREPARATION_TYPE } from '../glossary'
import type { Report } from './blocks'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Line in the file of an offset in the YAML text, which starts the line after `---`. */
function lineOf(yaml: string, offset: number, start: number | undefined): number | undefined {
  if (start === undefined) return undefined
  return start + 1 + (yaml.slice(0, offset).match(/\n/g)?.length ?? 0)
}

/**
 * Reads the YAML properties of any vault file, without checking its keys.
 * Unreadable properties give one diagnostic and null.
 */
export function parseProperties(node: Yaml | undefined, report: Report): Record<string, unknown> | null {
  if (!node) return {}
  // Diagnostics are located on the properties block.
  const line = node.position?.start.line
  try {
    const doc = parseDocument(node.value, { prettyErrors: false })
    const [error] = doc.errors
    if (error) {
      report({ message: 'Propriétés YAML illisibles', line: lineOf(node.value, error.pos[0], line) })
      return null
    }
    const value: unknown = doc.toJS()
    if (isRecord(value)) return value
    if (value != null) {
      report({ message: 'Les propriétés YAML ne forment pas une liste de clés', line })
      return null
    }
    return {}
  } catch {
    report({ message: 'Propriétés YAML illisibles', line })
    return null
  }
}

/**
 * Reads the YAML properties of a preparation, reporting each gap with AD-5.
 * Unreadable properties give one diagnostic and no key check.
 */
export function readProperties(node: Yaml | undefined, report: Report): Record<string, unknown> {
  const properties = parseProperties(node, report)
  if (properties === null) return {}
  const line = node?.position?.start.line

  const type = properties.type
  if (type === undefined) report({ message: 'Propriété « type » absente (attendu : preparation)', line })
  else if (type !== PREPARATION_TYPE) {
    report({ message: `Propriété « type » inattendue : ${String(type)} (attendu : preparation)`, line })
  }
  const seance = properties.seance
  if (seance === undefined) report({ message: 'Propriété « seance » absente (attendu : "NN")', line })
  else if (typeof seance !== 'string') {
    report({ message: `Propriété « seance » non textuelle : ${String(seance)} (attendu : "NN" entre guillemets)`, line })
  }
  return properties
}
