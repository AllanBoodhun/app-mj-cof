import remarkFrontmatter from 'remark-frontmatter'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'

/** The one Markdown parser of the vault: CommonMark, YAML frontmatter and GFM. */
export const parser = unified().use(remarkParse).use(remarkFrontmatter, ['yaml']).use(remarkGfm)
