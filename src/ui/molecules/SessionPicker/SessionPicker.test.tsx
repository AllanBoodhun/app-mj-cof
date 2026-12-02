import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { pickerKeyAction } from './pickerKeys'
import { SessionPicker } from './SessionPicker'

const SESSIONS = [
  { number: 6, title: 'La tour', hasReport: false, proposed: true },
  { number: 5, title: 'Port Ulysse', hasReport: true, proposed: false },
  { number: 4, title: '', hasReport: false, proposed: false },
]
const text = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&#x27;|&#39;/g, "'")
const picker = (number = 5) =>
  renderToStaticMarkup(<SessionPicker number={number} title="Port Ulysse" sessions={SESSIONS} onChoose={() => undefined} />)
/** Text of each option of the list, in order. */
const options = (html: string) => [...html.matchAll(/<li[^>]*role="option"[^>]*>([\s\S]*?)<\/li>/g)].map(([, body]) => text(body))

describe('SessionPicker (lot 6)', () => {
  it('shows the session as a button « Séance 05 · Titre ▾ » that opens a list, closed at first', () => {
    const html = picker()
    expect(html).toMatch(/<button[^>]*aria-haspopup="listbox"[^>]*aria-expanded="false"[^>]*>[\s\S]*Séance 05 · Port Ulysse[\s\S]*▾/)
    expect(html).toMatch(/<ul[^>]*role="listbox"[^>]*hidden=""/)
  })

  it('lists the sessions from the most recent, with « proposée » and « jouée »', () => {
    expect(options(picker())).toEqual(['Séance 06 · La tourproposée', 'Séance 05 · Port Ulyssejouée', 'Séance 04'])
  })

  it('marks the session shown as selected', () => {
    expect(picker(5)).toMatch(/<li[^>]*aria-selected="false"[^>]*>.*Séance 06/)
    expect(picker(5)).toMatch(/<li[^>]*aria-selected="true"[^>]*>.*Séance 05/)
  })
})

describe('pickerKeyAction', () => {
  it('arrows move within the list, Enter chooses, Escape closes', () => {
    expect(pickerKeyAction('ArrowDown', 1, 3)).toEqual({ type: 'move', index: 2 })
    expect(pickerKeyAction('ArrowDown', 2, 3)).toEqual({ type: 'move', index: 2 })
    expect(pickerKeyAction('ArrowUp', 0, 3)).toEqual({ type: 'move', index: 0 })
    expect(pickerKeyAction('End', 0, 3)).toEqual({ type: 'move', index: 2 })
    expect(pickerKeyAction('Enter', 2, 3)).toEqual({ type: 'choose', index: 2 })
    expect(pickerKeyAction('Escape', 2, 3)).toEqual({ type: 'close' })
    expect(pickerKeyAction('a', 2, 3)).toEqual({ type: 'none' })
    expect(pickerKeyAction('Enter', 0, 0)).toEqual({ type: 'none' })
  })
})
