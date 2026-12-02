import type { Inline } from '../../../domain/preparation'
import { WikiLink } from '../../atoms/WikiLink'
import { useEntityLinks } from '../../entityLinks'
import styles from './InlineContent.module.scss'

export interface InlineContentProps {
  inlines: readonly Inline[]
  /** False inside another control (a callout header): links become plain link text. */
  interactive?: boolean
}

/** The domain already keeps `https:` and `mailto:` only (AD-6); checked again before rendering a link. */
const SAFE_HREF = /^(https:|mailto:)/i

/** Renders the inline nodes of the domain model, never HTML (AD-6). */
export function InlineContent({ inlines, interactive = true }: InlineContentProps) {
  const links = useEntityLinks()
  return inlines.map((node, index) => {
    switch (node.type) {
      case 'text':
        return node.value
      case 'strong':
        return (
          <strong key={index}>
            <InlineContent inlines={node.children} interactive={interactive} />
          </strong>
        )
      case 'emphasis':
        return (
          <em key={index}>
            <InlineContent inlines={node.children} interactive={interactive} />
          </em>
        )
      case 'inlineCode':
        return (
          <code key={index} className={styles.code}>
            {node.value}
          </code>
        )
      case 'break':
        return <br key={index} />
      case 'externalLink':
        if (!interactive || !SAFE_HREF.test(node.href)) {
          return (
            <span key={index}>
              <InlineContent inlines={node.children} interactive={interactive} />
            </span>
          )
        }
        return (
          <a key={index} className={styles.external} href={node.href} target="_blank" rel="noopener noreferrer">
            <InlineContent inlines={node.children} interactive={interactive} />
          </a>
        )
      case 'wikiLink':
        return (
          <WikiLink
            key={index}
            label={node.alias || node.target}
            target={node.target}
            entityKey={links?.resolve(node.target)}
            onOpen={links?.open}
            interactive={interactive}
          />
        )
      default:
        return null
    }
  })
}
