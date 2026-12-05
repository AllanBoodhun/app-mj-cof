import { RULE_KEYWORDS_KEY, RULE_SOURCE_KEY, RULE_TYPE } from '../glossary'
import { entityKey } from '../names'
import { withoutMarkdownExtension } from '../paths'
import { analyzeSheet } from '../preparation'
import type { RuleSheet, VaultDiagnostic } from './model'

/** Diagnostic of a rule sheet whose `source` is missing or blank. */
export const RULE_WITHOUT_SOURCE = 'Règle sans source (propriété « source » attendue)'

/** A property value as a text: a string or a number, trimmed and on one line; '' otherwise. */
const textOf = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value).replace(/\s+/g, ' ').trim() : '')

/**
 * Reads a file of `Grimoire/` (any depth) as a rule sheet, or returns null when its `type`
 * is not `regle`. A rule without source gets a diagnostic, its path given.
 */
export function readRule(segments: string[], path: string, text: string): { rule: RuleSheet; diagnostics: VaultDiagnostic[] } | null {
  const { properties, blocks } = analyzeSheet(text)
  if (entityKey(textOf(properties.type)) !== RULE_TYPE) return null
  const name = withoutMarkdownExtension(segments.at(-1) ?? '')
  const raw = properties[RULE_KEYWORDS_KEY]
  const keywords = (Array.isArray(raw) ? raw : [raw]).map(textOf).filter(Boolean)
  const source = textOf(properties[RULE_SOURCE_KEY])
  const rule: RuleSheet = { key: entityKey(name), name, keywords, ...(source ? { source } : {}), blocks, path }
  return { rule, diagnostics: source ? [] : [{ message: RULE_WITHOUT_SOURCE, path }] }
}
