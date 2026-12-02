import { describe, expect, it } from 'vitest'
import { safeNextPath } from './safe-next-path'

const origin = 'https://platform.example'

describe('safeNextPath', () => {
  it('allows a same-origin relative path including query and hash', () => {
    expect(safeNextPath('/platform/admins?tab=active#list', origin))
      .toBe('/platform/admins?tab=active#list')
  })

  it('falls back for missing or non-relative destinations', () => {
    expect(safeNextPath(null, origin)).toBe('/')
    expect(safeNextPath('https://attacker.example', origin)).toBe('/')
  })

  it('blocks protocol-relative and backslash-based external redirects', () => {
    expect(safeNextPath('//attacker.example/path', origin)).toBe('/')
    expect(safeNextPath('/\\attacker.example/path', origin)).toBe('/')
  })

  it('blocks malformed URL values', () => {
    expect(safeNextPath('/%zz', origin)).toBe('/')
  })
})
