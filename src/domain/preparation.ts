import { safeAnalyze, type Analysis } from './preparation/analyze'
import type { Diagnostic, PreparationAnalysis } from './preparation/model'

// The one door to the reading of a preparation or a sheet (AD-4, AD-5, AD-6).

export type * from './preparation/model'
/** Links of inlines, and their plain text: as the reading writes it (a wikilink shows its alias, otherwise its target), or as asked. */
export { inlineLinks, inlineText, inlineTextWith, type ShowLink } from './preparation/inline'
export { analyzeSheet, propertyInlines, sheetSection, type SheetContent } from './preparation/sheet'
/** First non-blank line of text of blocks: by default the summary of a `pnj` callout; as asked, the line of an excerpt. */
export { firstLine, type LineReading } from './preparation/blockContent'

/** A part of the outline and the titles of its scenes. */
export interface OutlinePart {
  title: string
  /** True for the part created for `##` scenes found before any `#`. */
  implicit: boolean
  scenes: string[]
}

/** Outline of a preparation (AD-4): its parts, with the diagnostics about that structure. */
export interface Outline {
  parts: OutlinePart[]
  diagnostics: Diagnostic[]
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
 * `analyzePreparation` and the outline of the preparation (AD-4) from a single
 * parse: `#` = part, `##` = scene, with the diagnostics about that structure only.
 */
export function analyzePreparationWithOutline(markdown: string): { analysis: PreparationAnalysis; outline: Outline } {
  const result = safeAnalyze(markdown)
  return { analysis: { preparation: result.preparation, diagnostics: result.diagnostics }, outline: toOutline(result) }
}
