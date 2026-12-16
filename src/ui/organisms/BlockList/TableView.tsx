import type { CellAlign, Table } from '../../../domain/preparation'
import { InlineContent } from '../../molecules/InlineContent'
import styles from './BlockList.module.scss'

const ALIGN_CLASS: Record<Exclude<CellAlign, null>, string | undefined> = {
  left: styles.alignLeft,
  center: styles.alignCenter,
  right: styles.alignRight,
}

/** A table of the vault, its columns aligned as written (AD-6: no HTML from the vault). */
export function TableView({ table }: { table: Table }) {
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
