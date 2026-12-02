import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

const SCRIPT = fileURLToPath(new URL('./check-private-data.sh', import.meta.url))
let repo = ''

function makeRepo(files: string[]): string {
  repo = mkdtempSync(join(tmpdir(), 'ad12-'))
  spawnSync('git', ['init', '-q'], { cwd: repo })
  for (const file of files) {
    mkdirSync(dirname(join(repo, file)), { recursive: true })
    writeFileSync(join(repo, file), 'x')
  }
  spawnSync('git', ['add', '-A'], { cwd: repo })
  return repo
}

function check(dir: string) {
  return spawnSync('bash', [SCRIPT, dir], { encoding: 'utf8' })
}

afterEach(() => {
  if (repo) rmSync(repo, { recursive: true, force: true })
  repo = ''
})

describe('check-private-data.sh (AD-12)', () => {
  it('passes with code, README.md and Markdown under fixtures/ only', () => {
    const result = check(makeRepo(['README.md', 'src/a.ts', 'fixtures/vault/Séances/Préparation.md']))
    expect(result.status).toBe(0)
  })

  it.each([['docs/Sources/Livre de base.pdf'], ['Séances/Préparation.md'], ['src/notes.MD'], ['fixtures/x.pdf']])(
    'fails and names %s',
    (file) => {
      const result = check(makeRepo(['README.md', file]))
      expect(result.status).toBe(1)
      expect(result.stdout).toContain(file)
    },
  )

  it('fails outside a git repository', () => {
    repo = mkdtempSync(join(tmpdir(), 'ad12-'))
    expect(check(repo).status).not.toBe(0)
  })
})
