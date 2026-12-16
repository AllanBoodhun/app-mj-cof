import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { syntheticKey } from './cardKeys'
import { adventureAppearances, entityCards, placeLinks } from './entities'
import { noteCards } from './noteSearch'
import { RULE_CARD_PREFIX, ruleCards } from './ruleSearch'
import { SESSION_CARD_PREFIX, sessionCards } from './sessionSearch'
import { buildVaultModel, type VaultFile } from './vault'

const VAULT = fileURLToPath(new URL('../../fixtures/vault-exemple', import.meta.url))
const exampleFiles = (): VaultFile[] =>
  readdirSync(VAULT, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const path = join(entry.parentPath, entry.name)
      return { path: relative(VAULT, path).split('\\').join('/'), text: readFileSync(path, 'utf8') }
    })

describe('syntheticKey: the one rule of the card keys', () => {
  it('gives the session and rule prefixes and the key of « État du grimoire » their values', () => {
    expect(SESSION_CARD_PREFIX).toBe('\u0000session/')
    expect(RULE_CARD_PREFIX).toBe('\u0000regle/')
    expect(syntheticKey('vault-status')).toBe('\u0000vault-status')
  })

  it('Clés distinctes: no session, rule, note or status key of the example vault is the key of an entity card', () => {
    const model = buildVaultModel(exampleFiles())
    const appearances = adventureAppearances(model)
    const places = placeLinks(model, appearances)
    const entityKeys = new Set(model.sessions.flatMap((session) => [...entityCards(model, session, undefined, appearances, places).cards.keys()]))
    const synthetic = [...sessionCards(model).keys(), ...ruleCards(model.rules).keys(), ...noteCards(model).keys(), syntheticKey('vault-status')]

    expect(entityKeys.size).toBeGreaterThan(0)
    expect(synthetic.length).toBeGreaterThan(model.sessions.length)
    for (const key of synthetic) {
      expect(key.startsWith(syntheticKey(''))).toBe(true)
      expect(entityKeys.has(key)).toBe(false)
    }
    for (const key of entityKeys) expect(key.startsWith(syntheticKey(''))).toBe(false)
  })
})
