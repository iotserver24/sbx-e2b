// Builds any supported OS template in e2b's cloud (no local Docker needed).
//
// Usage:
//   node build-all.mjs                    # default set: ubuntu fedora arch
//   node build-all.mjs fedora alpine      # only named flavors
//   node build-all.mjs debian:bookworm    # with an OS version tag
//   node build-all.mjs ubuntu --pkg htop jq   # extra packages baked in
//
// e2b's API only accepts CPU counts of 1 or an even number, so 16 is the
// closest size to the requested 15 vCPUs.
import 'dotenv/config'
import { Template, defaultBuildLogger } from 'e2b'
import { buildSshTemplate, SUPPORTED_OS } from './template-generic.mjs'

// Template names keep the legacy ids for the original three.
const NAMES = { ubuntu: 'sbx-ssh-15c16g', fedora: 'sbx-ssh-fedora-15c16g', arch: 'sbx-ssh-arch-15c16g' }

const args = process.argv.slice(2)
const pkgIdx = args.indexOf('--pkg')
const extraPkgs = pkgIdx !== -1 ? args.splice(pkgIdx, 2)[1].split(',') : []
const gui = args.includes('--gui')
if (gui) args.splice(args.indexOf('--gui'), 1)
const requested = args.length ? args : ['ubuntu', 'fedora', 'arch']

for (const req of requested) {
  const [os, version] = req.split(':')
  const name = NAMES[os] ?? `sbx-ssh-${os}${version ? '-' + version : ''}-15c16g`
  console.log(`building ${os}${version ? ':' + version : ''} as '${name}' ...`)
  const tpl = buildSshTemplate(os, extraPkgs, version, { gui })
  const info = await Template.build(tpl, name, {
    cpuCount: 16,
    memoryMB: 16384,
    onBuildLogs: defaultBuildLogger(),
  })
  console.log(`${os}: id=${info.templateId} buildId=${info.buildId}`)
}
console.log(`\nsupported OS: ${SUPPORTED_OS.join(', ')} (+ any ':' version tag)`)
