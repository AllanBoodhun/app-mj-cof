/**
 * Removes Obsidian comments `%%…%%` (AD-4). Each line end of a comment is kept
 * with the blockquote or indent prefix of the next line (`\n> `), so line
 * numbers and the enclosing quote, callout or list item are unchanged. Like
 * Obsidian, an unclosed `%%` comments out the rest of the file.
 */
export function stripComments(markdown: string): string {
  return markdown.replace(/%%[\s\S]*?(?:%%|$)/g, (comment) =>
    comment
      .split('\n')
      .map((line, index) => (index === 0 ? '' : (/^[ \t>]*/.exec(line)?.[0] ?? '')))
      .join('\n'),
  )
}
