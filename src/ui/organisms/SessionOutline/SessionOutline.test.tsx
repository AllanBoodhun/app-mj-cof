import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { sceneStatus } from '../../../app/scenes'
import { analyzePreparation } from '../../../domain/preparation'
import { missingSessionLabel } from '../../labels'
import { SessionOutline } from './SessionOutline'

const { parts } = analyzePreparation(
  '# Port Ulysse\n\n## Rendez-vous au Chat Pito\n\n## Le port à l’aube\n\n# Exploration\n\n## Le mage dans sa grotte\n',
).preparation

const render = (playing: number | null, reading: number | null) =>
  renderToStaticMarkup(
    <SessionOutline
      heading="Séance 06"
      parts={parts}
      onSelectScene={() => undefined}
      statusOf={(number) => sceneStatus(number, playing, reading)}
      playingRank={playing ?? 0}
    />,
  )

/** Classes and text of each step of the outline, in order. */
function steps(html: string) {
  return [...html.matchAll(/<button type="button" class="([^"]*)"[^>]*>([\s\S]*?)<\/button>/g)].map(([, classes, body]) => ({
    classes: classes.split(' ').filter((c) => /playing|reading|done/.test(c)).map((c) => c.replace(/^_?(\w+?)_.*$/, '$1')),
    text: body.replace(/<[^>]+>/g, ''),
  }))
}

describe('SessionOutline: scene read, scene played, scenes done', () => {
  it('Lire ailleurs: scene 2 played with its badge, scene 1 read and done', () => {
    const html = render(2, 1)
    expect(steps(html)).toEqual([
      { classes: ['reading', 'done'], text: '1✔Rendez-vous au Chat Pito' },
      { classes: ['playing'], text: '2Le port à l’aubeen cours' },
      { classes: [], text: '3Le mage dans sa grotte' },
    ])
    expect(html).toContain('aria-current="step"')
  })

  it('fills the progress bar with the rank of the scene played over the number of scenes', () => {
    expect(render(2, 2)).toMatch(/role="progressbar"[^>]*aria-valuemax="3" aria-valuenow="2"[\s\S]*?width:66\.6/)
    expect(render(null, null)).toMatch(/aria-valuenow="0"[\s\S]*?width:0%/)
  })

  it('no scene played: no badge, nothing done', () => {
    const html = render(null, 3)
    expect(html).not.toContain('>en cours<')
    expect(html).not.toContain('✔')
  })
})

describe('SessionOutline: background refresh line (lot 10)', () => {
  const withRefresh = (refreshedAt: Date | null, paused: boolean) =>
    renderToStaticMarkup(
      <SessionOutline
        heading="Séance 06"
        parts={parts}
        onSelectScene={() => undefined}
        refresh={{ refreshedAt, paused, onReconnect: () => undefined }}
      />,
    )
  const text = (html: string) => html.replace(/<[^>]+>/g, '')

  it('shows the time of the last refresh at the bottom of the outline, after the scenes', () => {
    const html = withRefresh(new Date(2026, 11, 2, 21, 7), false)
    expect(text(html)).toMatch(/Le mage dans sa grotteActualisé à 21:07$/)
  })

  it('shows the pause and the reconnect button once the token expired', () => {
    const html = withRefresh(new Date(2026, 11, 2, 21, 7), true)
    expect(text(html)).toMatch(/Actualisation en pauseSe reconnecter$/)
    expect(text(html)).not.toContain('Actualisé à')
  })

  it('shows nothing before the first refresh', () => {
    expect(text(withRefresh(null, false))).toMatch(/Le mage dans sa grotte$/)
  })
})

describe('SessionOutline: session heading and picker (lot 6)', () => {
  it('says under the heading that the kept session left and the proposed one is open', () => {
    const html = renderToStaticMarkup(
      <SessionOutline heading="Séance 06" notice={missingSessionLabel(5)} parts={[]} onSelectScene={() => undefined} />,
    )
    expect(html).toMatch(/role="status"[^>]*>Séance 05 introuvable : séance proposée ouverte</)
  })

  it('shows the picker out of any h2, and names the outline with the heading', () => {
    const html = renderToStaticMarkup(
      <SessionOutline heading="Séance 06 · La tour" picker={<ul role="listbox"><li>x</li></ul>} parts={[]} onSelectScene={() => undefined} />,
    )
    expect(html).toMatch(/^<nav[^>]*aria-label="Séance 06 · La tour"/)
    expect(html).not.toContain('<h2')
  })
})
