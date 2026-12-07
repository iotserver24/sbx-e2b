import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { AuthenticationError } from 'e2b'
import { createSandboxService, userMessage } from '../service.mjs'
import { FLAVORS, MANAGED_TAG, TIMEOUT_MS } from '../../sbx-config.mjs'

const fixtureKey = 'e2b_fixture_for_tests'
const info = (sandboxId, flavor, state, managed = MANAGED_TAG) => ({
  sandboxId, templateId: FLAVORS[flavor], state, cpuCount: 16, memoryMB: 16384,
  endAt: state === 'running' ? new Date(1_700_000_000_000) : null,
  metadata: { managed, flavor }, lifecycle: { onTimeout: 'pause' },
})

function mockClient() {
  let records = [info('ubuntu-first', 'ubuntu', 'running'), info('fedora-first', 'fedora', 'paused'), info('other-project', 'arch', 'running', 'other')]
  const calls = []
  return {
    calls,
    list({ apiKey, query }) {
      if (apiKey !== fixtureKey) throw new AuthenticationError(`rejected: ${apiKey}`)
      const pages = records.filter((row) => !query.metadata || row.metadata.managed === query.metadata.managed)
      return { get hasNext() { return pages.length > 0 }, nextItems: async () => [pages.shift()] }
    },
    async create(options) {
      calls.push(['create', options])
      records.push(info('arch-created', options.metadata.flavor, 'running'))
    },
    async pause(id) { calls.push(['pause', id]); records.find((r) => r.sandboxId === id).state = 'paused' },
    async connect(id) { calls.push(['resume', id]); records.find((r) => r.sandboxId === id).state = 'running' },
    async kill(id) { calls.push(['delete', id]); records = records.filter((r) => r.sandboxId !== id) },
  }
}

const configured = (client, options) => createSandboxService({ client, env: { E2B_API_KEY: fixtureKey }, getAliases: () => ({}), ...options })
const row = (state, flavor) => state.rows.find((r) => r.flavor === flavor)

test('lists every page without exposing unrelated sandboxes; includes explicitly linked aliases', async () => {
  const client = mockClient()
  const state = await configured(client).readState()
  assert.equal(state.mode, 'environment')
  assert.equal(row(state, 'ubuntu').id, 'ubuntu-first')
  assert.equal(row(state, 'fedora').state, 'paused')
  assert.equal(row(state, 'arch').id, null)
  const linked = configured(client, { getAliases: () => ({ dev: { sandboxId: 'other-project', template: 'linked' }, gone: { sandboxId: 'not-there' } }) })
  const aliases = await linked.readState()
  assert.equal(row(aliases, 'dev').id, 'other-project')
  assert.equal(row(aliases, 'gone').attached, true)
  await assert.rejects(linked.action('start', 'gone', null), /cannot be started/)
})

test('runs lifecycle actions against the selected instance and rejects stale, foreign, or invalid targets', async () => {
  const client = mockClient()
  const service = configured(client)
  assert.equal(row(await service.action('start', 'arch', null), 'arch').id, 'arch-created')
  assert.equal(client.calls[0][1].timeoutMs, TIMEOUT_MS)
  assert.deepEqual(client.calls[0][1].lifecycle, { onTimeout: 'pause', autoResume: true })
  assert.equal(row(await service.action('pause', 'ubuntu', 'ubuntu-first'), 'ubuntu').state, 'paused')
  assert.equal(row(await service.action('resume', 'fedora', 'fedora-first'), 'fedora').state, 'running')
  assert.equal(row(await service.action('delete', 'arch', 'arch-created'), 'arch').state, 'ready')
  await assert.rejects(service.action('delete', 'arch', 'arch-created'), /sandbox changed/)
  await assert.rejects(service.action('delete', 'arch', 'other-project'), /sandbox changed/)
  await assert.rejects(service.action('delete', 'arch', 'other;bad'), /Invalid sandbox/)
  await assert.rejects(service.action('start', 'not-configured', null), /sandbox changed/)
  await assert.rejects(service.action('resume', 'ubuntu', null), /sandbox changed/)
  await assert.rejects(service.resolve('ssh', 'ubuntu', 'ubuntu-first'), /needs to be running/)
  assert.deepEqual(client.calls.map(([name]) => name), ['create', 'pause', 'resume', 'delete'])
})

test('demo mutates only local sample data and blocks concurrent state changes', async () => {
  const client = mockClient()
  const service = configured(client, { demo: true, now: () => 1_700_000_000_000 })
  const start = service.action('start', 'arch', null)
  await assert.rejects(service.setDemo(false), /change is in progress/)
  assert.equal(row(await start, 'arch').endAt, 1_700_000_000_000 + TIMEOUT_MS)
  assert.equal((await service.resolve('ssh', 'arch', 'demo-arch')).demo, true)
  assert.equal(row(await service.action('delete', 'ubuntu', 'demo-ubuntu-7k4m2'), 'ubuntu').state, 'ready')
  assert.equal(client.calls.length, 0)
  assert.equal(row(await service.setDemo(false), 'ubuntu').id, 'ubuntu-first')
})

test('validates before saving a key, saves with private permissions, and never returns or echoes the key', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'sbx-service-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const credentialsFile = join(dir, '.sbx', 'credentials')
  const client = mockClient()
  const service = configured(client, { credentialsFile, env: {} })
  assert.equal((await service.readState()).mode, null)
  await assert.rejects(service.login('bad'), /Enter an E2B API key/)
  await assert.rejects(service.login('e2b_rejected_fixture'), (error) => !userMessage(error).includes('e2b_rejected_fixture'))
  await assert.rejects(stat(credentialsFile), { code: 'ENOENT' })
  assert.equal((await service.login(` ${fixtureKey} `)).mode, 'saved')
  assert.equal((await stat(credentialsFile)).mode & 0o777, 0o600)
  assert.equal((await readFile(credentialsFile, 'utf8')).trim(), fixtureKey)
  assert.ok(!JSON.stringify(await service.readState()).includes(fixtureKey))
  assert.equal((await service.logout()).mode, null)
  await assert.rejects(stat(credentialsFile), { code: 'ENOENT' })
  await assert.rejects(configured(client).login(fixtureKey), /Unset E2B_API_KEY/)
})
