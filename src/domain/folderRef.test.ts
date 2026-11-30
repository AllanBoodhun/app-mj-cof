import { describe, expect, it } from 'vitest'
import { parseFolderRef } from './folderRef'

const ID = '1AbC_dEf-GhIjKlMnOpQrStUv'

describe('parseFolderRef', () => {
  it('accepts a raw ID', () => {
    expect(parseFolderRef(`  ${ID} `)).toBe(ID)
  })

  it('accepts Drive folder URLs', () => {
    expect(parseFolderRef(`https://drive.google.com/drive/folders/${ID}?usp=sharing`)).toBe(ID)
    expect(parseFolderRef(`https://drive.google.com/drive/u/0/folders/${ID}`)).toBe(ID)
    expect(parseFolderRef(`https://drive.google.com/open?id=${ID}`)).toBe(ID)
  })

  it('rejects anything else', () => {
    expect(parseFolderRef('mon dossier')).toBeNull()
    expect(parseFolderRef('')).toBeNull()
    expect(parseFolderRef(`https://example.com/folders/${ID}`)).toBeNull()
    expect(parseFolderRef('https://drive.google.com/drive/my-drive')).toBeNull()
  })
})
