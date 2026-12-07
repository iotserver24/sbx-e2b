import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { AuthenticationError, NotFoundError, Sandbox, TimeoutError } from 'e2b'
import { CREDS_FILE, FLAVORS, MANAGED_TAG, TIMEOUT_MS, readCredential, readCustomFlavors, templateFor, validFlavor, validSandboxId } from '../sbx-config.mjs'

export class UserError extends Error {}

export function userMessage(error) {
  if (error instanceof UserError) return error.message
  if (error instanceof AuthenticationError || error?.status === 401 || error?.status === 403) {
    return 'E2B rejected this API key. Check the key in Settings and try again.'
  }
  if (error instanceof NotFoundError) return 'E2B could not find the sandbox or template. Refresh and check the template in your account.'
  if (error instanceof TimeoutError) return 'E2B took too long to respond. Refresh before trying again.'
  return 'The request could not be completed. Check your connection and try again.'
}

function sandboxRow(flavor, template, info, attached) {
  const id = info?.sandboxId ?? null
  const endAt = new Date(info?.endAt ?? NaN).getTime()
  return {
    flavor, template, id, attached,
    state: info?.state ?? 'ready',
    cpu: Number.isFinite(info?.cpuCount) ? info.cpuCount : null,
    memory: Number.isFinite(info?.memoryMB) ? info.memoryMB : null,
    endAt: Number.isFinite(endAt) ? endAt : null,
    desktop: flavor === 'ubuntu-gui',
    pausesOnTimeout: info?.lifecycle?.onTimeout === 'pause',
  }
}

function demoData(now) {
  const sample = (flavor, sandboxId, state, endAt = null) => ({
    sandboxId, state, endAt, cpuCount: 16, memoryMB: 16384,
    templateId: templateFor(flavor, {}), metadata: { managed: MANAGED_TAG, flavor }, lifecycle: { onTimeout: 'pause' },
  })
  return [sample('ubuntu', 'demo-ubuntu-7k4m2', 'running', now() + 9 * 60_000), sample('fedora', 'demo-fedora-bn9q5', 'paused')]
}

export function createSandboxService({ client = Sandbox, credentialsFile = CREDS_FILE, env = process.env,
  getAliases = readCustomFlavors, now = Date.now, demo = false } = {}) {
  let samples = demo ? demoData(now) : null
  let busy = false
  const credential = () => readCredential(credentialsFile, env)
  const options = (key) => ({ apiKey: key, requestTimeoutMs: 20_000 })

  async function exclusive(fn) {
    if (busy) throw new UserError('Another change is in progress. Wait for it to finish and try again.')
    busy = true
    try { return await fn() } finally { busy = false }
  }

  async function listRows(key) {
    const aliases = Object.fromEntries(Object.entries(samples ? {} : getAliases()).filter(([name]) => validFlavor(name)))
    const aliasIds = new Set(Object.values(aliases).map((alias) => alias?.sandboxId).filter(validSandboxId))
    const flavors = new Set([...Object.keys(FLAVORS), ...Object.keys(aliases)])
    const items = samples ? [...samples] : []
    if (!samples && key) {
      const query = { state: ['running', 'paused'], ...(!aliasIds.size && { metadata: { managed: MANAGED_TAG } }) }
      const paginator = client.list({ ...options(key), query })
      while (paginator.hasNext) items.push(...await paginator.nextItems())
    }
    const managed = new Map()
    const byId = new Map()
    for (const item of items) {
      if (!validSandboxId(item.sandboxId) || !['running', 'paused'].includes(item.state)) continue
      byId.set(item.sandboxId, item)
      const flavor = item.metadata?.flavor
      if (item.metadata?.managed !== MANAGED_TAG || !validFlavor(flavor)) continue
      flavors.add(flavor)
      if (!managed.has(flavor)) managed.set(flavor, [])
      managed.get(flavor).push(item)
    }
    return [...flavors].flatMap((flavor) => {
      const aliasId = Object.hasOwn(aliases, flavor) ? aliases[flavor]?.sandboxId : null
      const attached = validSandboxId(aliasId)
      const infos = attached ? [byId.get(aliasId)] : managed.get(flavor) ?? [null]
      return infos.map((info) => sandboxRow(flavor, info?.templateId ?? templateFor(flavor, aliases), info, attached))
    })
  }

  async function readState() {
    const { key, source } = samples ? {} : credential()
    const mode = samples ? 'demo' : source
    if (!mode) return { mode, rows: [], error: null }
    try { return { mode, rows: await listRows(key), error: null } }
    catch (error) { return { mode, rows: [], error: userMessage(error) } }
  }

  async function findTarget(action, flavor, id, key) {
    if (!validFlavor(flavor) || (id !== null && !validSandboxId(id))) throw new UserError('Invalid sandbox selection.')
    if (!samples && !key) throw new UserError('Connect an E2B API key in Settings first.')
    const rows = await listRows(key)
    const row = rows.find((item) => item.flavor === flavor && item.id === id)
    if (!row) throw new UserError('The sandbox changed. Refresh and select it again.')
    if (action === 'start' && (row.id || row.attached)) throw new UserError('This flavor cannot be started from a template.')
    if (action !== 'start' && !row.id) throw new UserError('There is no sandbox for this flavor yet.')
    if (action === 'resume' && row.state !== 'paused') throw new UserError('Only paused sandboxes can resume.')
    if (['pause', 'ssh', 'desktop', 'copy-ssh'].includes(action) && row.state !== 'running') throw new UserError('The sandbox needs to be running.')
    if (action === 'desktop' && !row.desktop) throw new UserError('This flavor does not have a desktop.')
    return row
  }

  return {
    readState,
    setDemo: (enabled) => exclusive(async () => {
      if (typeof enabled !== 'boolean') throw new UserError('Invalid mode.')
      samples = enabled ? (samples ?? demoData(now)) : null
      return readState()
    }),
    login: (input) => exclusive(async () => {
      if (samples) throw new UserError('Exit the demo before connecting an E2B account.')
      if (credential().source === 'environment') throw new UserError('Unset E2B_API_KEY before saving a different key.')
      const key = typeof input === 'string' ? input.trim() : ''
      if (!/^e2b_[A-Za-z0-9_-]{8,256}$/.test(key)) throw new UserError('Enter an E2B API key starting with e2b_.')
      const rows = await listRows(key)
      const dir = dirname(credentialsFile)
      const temp = `${credentialsFile}.${randomUUID()}.tmp`
      try {
        await mkdir(dir, { recursive: true, mode: 0o700 })
        await writeFile(temp, `${key}\n`, { flag: 'wx', mode: 0o600 })
        await rename(temp, credentialsFile)
      } catch {
        throw new UserError('Could not save the E2B API key in ~/.sbx. Check the directory permissions.')
      } finally { await rm(temp, { force: true }).catch(() => {}) }
      return { mode: 'saved', rows, error: null }
    }),
    logout: () => exclusive(async () => {
      if (samples || credential().source !== 'saved') throw new UserError('There is no saved key to disconnect.')
      await rm(credentialsFile, { force: true })
      return readState()
    }),
    resolve: (action, flavor, id) => exclusive(async () => ({ row: await findTarget(action, flavor, id, samples ? null : credential().key), demo: !!samples })),
    action: (action, flavor, id) => exclusive(async () => {
      if (!['start', 'pause', 'resume', 'delete'].includes(action)) throw new UserError('Unknown sandbox action.')
      const key = samples ? null : credential().key
      const row = await findTarget(action, flavor, id, key)
      if (samples) {
        if (action === 'start') samples.push({
          sandboxId: `demo-${flavor}`, templateId: row.template, state: 'running', endAt: now() + TIMEOUT_MS,
          cpuCount: 16, memoryMB: 16384, metadata: { managed: MANAGED_TAG, flavor }, lifecycle: { onTimeout: 'pause' },
        })
        else if (action === 'delete') samples = samples.filter((item) => item.sandboxId !== id)
        else Object.assign(samples.find((item) => item.sandboxId === id), {
          state: action === 'pause' ? 'paused' : 'running', endAt: action === 'resume' ? now() + TIMEOUT_MS : null,
        })
      } else {
        const opts = options(key)
        if (action === 'start') await client.create({ apiKey: key, template: row.template, timeoutMs: TIMEOUT_MS, metadata: { managed: MANAGED_TAG, flavor }, lifecycle: { onTimeout: 'pause', autoResume: true } })
        if (action === 'pause') await client.pause(id, opts)
        if (action === 'resume') await client.connect(id, { ...opts, timeoutMs: TIMEOUT_MS })
        if (action === 'delete') await client.kill(id, opts)
      }
      return readState()
    }),
  }
}
