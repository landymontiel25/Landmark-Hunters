import { describe, it, expect } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { moveSourcemaps } from './hiddenSourcemaps.mjs'

// D7: web source maps never stay in dist (Vercel serves it, cap sync copies it).
describe('moveSourcemaps', () => {
  it('moves every .map out of dist, keeping its path, and leaves the rest', () => {
    const base = mkdtempSync(join(tmpdir(), 'lh-maps-'))
    const dist = join(base, 'dist')
    mkdirSync(join(dist, 'assets'), { recursive: true })
    writeFileSync(join(dist, 'index.html'), '<html></html>')
    writeFileSync(join(dist, 'assets', 'index-a.js'), 'x')
    writeFileSync(join(dist, 'assets', 'index-a.js.map'), '{"v":3}')
    const moved = moveSourcemaps(dist, join(base, 'sourcemaps'))
    expect(moved).toEqual([join('assets', 'index-a.js.map')])
    expect(existsSync(join(dist, 'assets', 'index-a.js.map'))).toBe(false)
    expect(existsSync(join(dist, 'assets', 'index-a.js'))).toBe(true)
    expect(readFileSync(join(base, 'sourcemaps', 'assets', 'index-a.js.map'), 'utf8')).toBe('{"v":3}')
  })

  it('vite builds hidden maps through the plugin', () => {
    const cfg = readFileSync('vite.config.js', 'utf8')
    expect(cfg).toContain("sourcemap: 'hidden'")
    expect(cfg).toContain('hiddenSourcemaps()')
  })
})
