import type { Block, CellAlign, List, Table } from '../../../domain/preparation'
import { TASK_DONE_LABEL, TASK_TODO_LABEL } from '../../labels'
import { CalloutBlock } from '../../molecules/CalloutBlock'
import { InlineContent } from '../../molecules/InlineContent'
import { stableKeys } from '../../stableKeys'
import styles from './BlockList.module.scss'

export interface BlockListProps {
  blocks: readonly Block[]
}

/** Renders the blocks of the domain model, recursively; never HTML from the vault (AD-6). */
export function BlockList({ blocks }: BlockListProps) {
  if (blocks.length === 0) return null
  const keys = stableKeys(blocks.map(identity))
  return (
    // `data-block-list`: the reading anchors on these blocks (AD-10).
    <div className={styles.blocks} data-block-list="">
      {blocks.map((block, index) => (
        <BlockView key={keys[index]} block={block} />
      ))}
    </div>
  )
}

/**
 * Identity of a block for its React key: a callout is known by its type, sign and title,
 * so that its open state stays on it after a refresh and a changed callout starts again
 * from its default state.
 */
function identity(block: Block): string {
  if (block.type !== 'callout') return block.type
  return ['callout', block.kind, block.rawKind, String(block.folded), JSON.stringify(block.title)].join('|')
}

function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case 'paragraph':
      return (
        <p>
          <InlineContent inlines={block.children} />
        </p>
      )
    case 'list':
      return <ListView list={block} />
    case 'table':
      return <TableView table={block} />
    case 'code':
      return (
        <pre className={styles.code}>
          <code>{block.value}</code>
        </pre>
      )
    case 'thematicBreak':
      return <hr className={styles.rule} />
    case 'subheading': {
      const Heading = (['h3', 'h4', 'h5', 'h6'] as const)[Math.min(Math.max(block.depth, 3), 6) - 3]
      return (
        <Heading className={styles.subheading}>
          <InlineContent inlines={block.children} />
        </Heading>
      )
    }
    case 'quote':
      return (
        <blockquote className={styles.quote}>
          <BlockList blocks={block.blocks} />
        </blockquote>
      )
    case 'callout':
      return (
        <CalloutBlock
          kind={block.kind}
          rawKind={block.rawKind}
          folded={block.folded}
          title={block.title.length > 0 && <InlineContent inlines={block.title} interactive={false} />}
        >
          <BlockList blocks={block.blocks} />
        </CalloutBlock>
      )
    default:
      return null
  }
}

function ListView({ list }: { list: List }) {
  const items = list.items.map((item, index) => (
    <li key={index} className={item.checked === null ? undefined : styles.task}>
      {item.checked !== null && (
        <span className={styles.check} role="img" aria-label={item.checked ? TASK_DONE_LABEL : TASK_TODO_LABEL}>
          {item.checked ? '☑' : '☐'}
        </span>
      )}
      <BlockList blocks={item.blocks} />
    </li>
  ))
  if (list.ordered) {
    return (
      <ol className={`${styles.list} ${styles.ordered}`} start={list.start ?? undefined}>
        {items}
      </ol>
    )
  }
  return <ul className={styles.list}>{items}</ul>
}

const ALIGN_CLASS: Record<Exclude<CellAlign, null>, string | undefined> = {
  left: styles.alignLeft,
  center: styles.alignCenter,
  right: styles.alignRight,
}

function TableView({ table }: { table: Table }) {
  const [header, ...body] = table.rows
  const alignOf = (column: number) => {
    const align = table.align[column]
    return align ? ALIGN_CLASS[align] : undefined
  }
  return (
    <div className={styles.tableScroll}>
      <table className={styles.table}>
        {header && (
          <thead>
            <tr>
              {header.map((cell, column) => (
                <th key={column} className={alignOf(column)}>
                  <InlineContent inlines={cell} />
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {body.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, column) => (
                <td key={column} className={alignOf(column)}>
                  <InlineContent inlines={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
