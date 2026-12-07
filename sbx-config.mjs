import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const MANAGED_TAG = 'sbx-managed-v1'
export const TIMEOUT_MS = 15 * 60 * 1000
export const CREDS_FILE = join(homedir(), '.sbx', 'credentials')
export const FLAVORS_FILE = join(homedir(), '.sbx', 'flavors.json')
export const FLAVORS = Object.freeze({
  ubuntu: 'sbx-ssh-15c16g',
  fedora: 'sbx-ssh-fedora-15c16g',
  arch: 'sbx-ssh-arch-15c16g',
  'ubuntu-gui': 'biuvwq5wtci5h8vlss02',
})

export const validFlavor = (value) => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,62}$/.test(value)
export const validSandboxId = (value) => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,55}$/.test(value)

export function readCredential(file = CREDS_FILE, env = process.env) {
  const key = env.E2B_API_KEY?.trim()
  if (key) return { key, source: 'environment' }
  try {
    const saved = readFileSync(file, 'utf8').trim()
    if (saved) return { key: saved, source: 'saved' }
  } catch { /* no readable saved key */ }
  return { key: null, source: null }
}

export function readCustomFlavors() {
  try {
    const value = JSON.parse(readFileSync(FLAVORS_FILE, 'utf8'))
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch { /* no readable flavor configuration */ }
  return {}
}

export function templateFor(flavor, custom = readCustomFlavors()) {
  if (Object.hasOwn(FLAVORS, flavor)) return FLAVORS[flavor]
  if (Object.hasOwn(custom, flavor) && typeof custom[flavor]?.template === 'string') return custom[flavor].template
  return `sbx-ssh-${flavor}-15c16g`
}
