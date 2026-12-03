import { ATTACHMENT_EXTENSIONS, GRIMOIRE_DIR, SESSION_FILES } from '../glossary'
import { entityKey, sameName } from '../names'
import { pathSegments, withoutMarkdownExtension } from '../paths'

const SESSION_FILE_KEYS = new Set(SESSION_FILES.map((file) => entityKey(withoutMarkdownExtension(file))))
const ATTACHMENTS = new Set<string>(ATTACHMENT_EXTENSIONS)

export interface LinkName {
  key: string
  name: string
  /** True when the link is written as a path into `Grimoire/`. */
  inGrimoire: boolean
  /** True when the name ends with an attachment extension (`.pdf`, `.png`…). */
  attachment: boolean
}

/**
 * Name a link points to: the last segment of its target, without `#section`
 * nor `.md`. Null for an empty link or a session file. Unlike a file name,
 * a link is written by hand: its segments and its name are trimmed.
 */
export function linkName(target: string): LinkName | null {
  const segments = pathSegments(target.split('#')[0])
    .map((s) => s.trim())
    .filter(Boolean)
  const name = withoutMarkdownExtension(segments.at(-1) ?? '').trim()
  const key = entityKey(name)
  if (!key || SESSION_FILE_KEYS.has(key)) return null
  const extension = /\.([^.\s]+)$/.exec(name)?.[1]?.toLowerCase()
  return {
    key,
    name: name.replace(/\s+/g, ' '),
    inGrimoire: segments.slice(0, -1).some((s) => sameName(s, GRIMOIRE_DIR)),
    attachment: extension !== undefined && ATTACHMENTS.has(extension),
  }
}
