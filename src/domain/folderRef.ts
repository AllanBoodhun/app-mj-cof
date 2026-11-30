const ID_PATTERN = /^[A-Za-z0-9_-]{10,}$/

/**
 * Reads a Drive folder ID from what the user pasted: a raw ID, a
 * `…/folders/<id>` URL or an `…?id=<id>` URL. Returns null otherwise.
 */
export function parseFolderRef(input: string): string | null {
  const text = input.trim()
  if (ID_PATTERN.test(text)) return text

  let url: URL
  try {
    url = new URL(text)
  } catch {
    return null
  }
  if (!/(^|\.)google\.com$/.test(url.hostname)) return null

  const fromPath = /\/folders\/([A-Za-z0-9_-]+)/.exec(url.pathname)?.[1]
  const candidate = fromPath ?? url.searchParams.get('id') ?? ''
  return ID_PATTERN.test(candidate) ? candidate : null
}
