import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AwayBanner } from '../AwayBanner'
import { ReadingBanner, type ReadingBannerProps } from './ReadingBanner'

const SCENE_1 = { number: 1, title: 'Rendez-vous au Chat Pito', partTitle: 'Port Ulysse' }
const text = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&#x27;|&#39;/g, "'")
const banner = (props: Partial<ReadingBannerProps>) =>
  renderToStaticMarkup(
    <ReadingBanner reading={SCENE_1} noPlaying={false} readOnly={false} canPlay onPlay={() => undefined} {...props} />,
  )
/** The « Jouer » button tag, without its label. */
const playButton = (html: string) => /<button[^>]*>▶ Jouer cette scène<\/button>/.exec(html)?.[0] ?? ''

describe('ReadingBanner', () => {
  it('shows part › scene read and « ▶ Jouer cette scène »', () => {
    const html = banner({})
    expect(text(html)).toContain('Port Ulysse › Scène 1 — Rendez-vous au Chat Pito')
    expect(playButton(html)).not.toMatch(/disabled|aria-hidden/)
  })

  it('« Jouer » not offered: the button keeps its room, hidden and out of reach', () => {
    const button = playButton(banner({ canPlay: false }))
    expect(button).toMatch(/class="[^"]*hidden[^"]*"/)
    expect(button).toContain('aria-hidden="true"')
    expect(button).toContain('tabindex="-1"')
  })

  it('says when no scene is played, on the same line', () => {
    expect(text(banner({ noPlaying: true }))).toContain('Rendez-vous au Chat Pito · Aucune scène en cours')
  })

  it('Avant la 1re scène: no scene read', () => {
    expect(text(banner({ reading: null, canPlay: false, noPlaying: true }))).toContain('Avant la première scène')
  })

  it('Second onglet: says another window leads, and disables « Jouer »', () => {
    const html = banner({ readOnly: true })
    expect(text(html)).toContain('Une autre fenêtre mène la séance.')
    expect(playButton(html)).toContain('disabled=""')
  })
})

describe('AwayBanner', () => {
  const playing = { number: 2, title: 'Le port à l’aube' }

  it('Lire ailleurs: « Tu lis la Scène 1 · scène en cours : Scène 2 — … » with « ↩ Revenir »', () => {
    const html = renderToStaticMarkup(<AwayBanner readingNumber={1} playing={playing} away onReturn={() => undefined} />)
    expect(text(html)).toContain('Tu lis la Scène 1 · scène en cours : Scène 2 — Le port à l’aube')
    expect(html).toMatch(/<button type="button" class="[^"]*primary[^"]*">↩ Revenir<\/button>/)
    expect(html).not.toContain('aria-hidden')
  })

  it('reading in the preamble: names the start of the preparation', () => {
    const html = renderToStaticMarkup(<AwayBanner readingNumber={null} playing={playing} away onReturn={() => undefined} />)
    expect(text(html)).toContain('Tu lis le début de la préparation · scène en cours : Scène 2 — Le port à l’aube')
  })

  it('not away: keeps its slot, empty and hidden', () => {
    const html = renderToStaticMarkup(<AwayBanner readingNumber={2} playing={playing} away={false} onReturn={() => undefined} />)
    expect(html).toMatch(/^<div class="[^"]*hidden[^"]*" aria-hidden="true">/)
    expect(text(html)).not.toContain('Tu lis')
  })
})
