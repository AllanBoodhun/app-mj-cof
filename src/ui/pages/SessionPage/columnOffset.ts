/**
 * How far the top of `element` is below the top of the visible part of the
 * reading column, in pixels (negative when it is scrolled above it).
 * Adding `column.scrollTop` gives its position in the column's content.
 */
export function offsetInColumn(column: HTMLElement, element: Element): number {
  return element.getBoundingClientRect().top - column.getBoundingClientRect().top
}
