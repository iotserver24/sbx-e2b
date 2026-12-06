// Builds the template in e2b's cloud (no local Docker needed).
// e2b's API only accepts CPU counts of 1 or an even number, so 16 is the
// closest size to the requested 15 vCPUs.
import 'dotenv/config'
import { Template, defaultBuildLogger } from 'e2b'
import { template } from './template.mjs'

const NAME = 'sbx-ssh-15c16g'

const info = await Template.build(template, NAME, {
  cpuCount: 16,
  memoryMB: 16384,
  onBuildLogs: defaultBuildLogger(),
})

console.log(`template '${NAME}' built: id=${info.templateId} buildId=${info.buildId}`)
