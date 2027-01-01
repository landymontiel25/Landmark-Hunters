import { mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

// Web source maps are built (vite build.sourcemap 'hidden': no
// sourceMappingURL comment in any .js) and then moved out of dist into
// sourcemaps/ (git-ignored), so neither Vercel (it serves dist) nor the
// iPhone app (cap sync copies dist) ever ships them (D7, 2026-12-31;
// docs/crash-reporting.md). Returns the moved files, relative to dist.
export function moveSourcemaps(distDir, outDir) {
  const moved = []
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      if (statSync(p).isDirectory()) walk(p)
      else if (name.endsWith('.map')) {
        const rel = relative(distDir, p)
        const to = join(outDir, rel)
        mkdirSync(dirname(to), { recursive: true })
        renameSync(p, to)
        moved.push(rel)
      }
    }
  }
  walk(distDir)
  return moved
}

// The Vite plugin: runs once the build has written dist.
export function hiddenSourcemaps({ outDir = 'sourcemaps' } = {}) {
  let distDir = 'dist'
  let root = process.cwd()
  return {
    name: 'lh-hidden-sourcemaps',
    apply: 'build',
    configResolved(cfg) {
      root = cfg.root
      distDir = resolve(cfg.root, cfg.build.outDir)
    },
    closeBundle() {
      // Only this build's maps: the last build's go first.
      const to = resolve(root, outDir)
      rmSync(to, { recursive: true, force: true })
      moveSourcemaps(distDir, to)
    },
  }
}
