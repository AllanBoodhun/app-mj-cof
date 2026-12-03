import { MARKDOWN_EXTENSION } from './glossary'

// Paths of the vault: one definition per operation. Comparing names is `names.ts`'s job.

/** Segments of a `/`-separated path, NFC, without empty ones. Segments are not trimmed. */
export function pathSegments(path: string): string[] {
  return path.normalize('NFC').split('/').filter(Boolean)
}

/** True for a file name ending with `.md`, whatever its case (AD-2). */
export function isMarkdownFile(name: string): boolean {
  return name.toLowerCase().endsWith(MARKDOWN_EXTENSION)
}

/** File name without its `.md` extension (any case); other names unchanged. Not trimmed. */
export function withoutMarkdownExtension(name: string): string {
  return isMarkdownFile(name) ? name.slice(0, -MARKDOWN_EXTENSION.length) : name
}
