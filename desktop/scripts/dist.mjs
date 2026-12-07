import { build } from 'esbuild'
import { cp, copyFile, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

const desktop = join(import.meta.dirname, '..')
process.chdir(desktop)

await build({ entryPoints: ['renderer/app.js'], bundle: true, format: 'esm', outfile: 'renderer/app.bundle.js' })
await build({
  entryPoints: ['main.mjs'], bundle: true, platform: 'node', format: 'cjs',
  external: ['electron', 'node-pty'], outfile: 'build/main.cjs',
})
await build({
  entryPoints: ['../sbxctl.mjs'], bundle: true, platform: 'node', format: 'esm',
  banner: { js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);' },
  outfile: 'build/sbxctl.mjs',
})

const runtime = 'build/runtime'
await rm(runtime, { recursive: true, force: true })
await mkdir(join(runtime, 'renderer', 'fonts'), { recursive: true })
for (const file of ['index.html', 'app.bundle.js', 'app.bundle.css', 'theme-init.js', 'styles.css']) {
  await copyFile(join('renderer', file), join(runtime, 'renderer', file))
}
await cp('renderer/fonts', join(runtime, 'renderer', 'fonts'), { recursive: true })
await copyFile('icon.svg', join(runtime, 'icon.svg'))
await copyFile('preload.cjs', join(runtime, 'preload.cjs'))
await copyFile('build/sbxctl.mjs', join(runtime, 'sbxctl.mjs'))
console.log('Staged main process, CLI, and renderer runtime.')
