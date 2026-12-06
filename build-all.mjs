// Builds any or all sandbox templates in e2b's cloud (no local Docker needed).
// Usage:
//   node build-all.mjs              # build ubuntu + fedora + arch
//   node build-all.mjs fedora arch  # build only the named flavors
// e2b's API only accepts CPU counts of 1 or an even number, so 16 is the
// closest size to the requested 15 vCPUs.
import 'dotenv/config'
import { Template, defaultBuildLogger } from 'e2b'
import { template as ubuntu } from './template.mjs'
import { template as fedora } from './template-fedora.mjs'
import { template as arch } from './template-arch.mjs'

const TEMPLATES = {
  ubuntu: { mod: ubuntu, name: 'sbx-ssh-15c16g' },
  fedora: { mod: fedora, name: 'sbx-ssh-fedora-15c16g' },
  arch: { mod: arch, name: 'sbx-ssh-arch-15c16g' },
}

const requested = process.argv.slice(2)
const unknown = requested.filter((f) => !TEMPLATES[f])
if (unknown.length) {
  console.error(`unknown flavor(s): ${unknown.join(', ')} — available: ${Object.keys(TEMPLATES).join(', ')}`)
  process.exit(1)
}
const flavors = requested.length ? requested : Object.keys(TEMPLATES)

for (const flavor of flavors) {
  const { mod, name } = TEMPLATES[flavor]
  console.log(`building ${flavor} as '${name}' ...`)
  const info = await Template.build(mod, name, {
    cpuCount: 16,
    memoryMB: 16384,
    onBuildLogs: defaultBuildLogger(),
  })
  console.log(`${flavor}: id=${info.templateId} buildId=${info.buildId}`)
}
