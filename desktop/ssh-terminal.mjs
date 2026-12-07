import { homedir } from 'node:os'
import { UserError } from './service.mjs'

const maxInput = 1_048_576
const highWater = 262_144
const sizeOK = (cols, rows) => Number.isInteger(cols) && Number.isInteger(rows) && cols >= 2 && cols <= 1000 && rows >= 1 && rows <= 1000
const tokenOK = (token) => typeof token === 'string' && /^[0-9a-f-]{36}$/.test(token)

export function createSshTerminal({ spawn, send }) {
  let active
  const lookup = (token) => active?.token === token ? active : undefined

  function stop(current, reason) {
    if (!current) return
    active = undefined
    try { current.process?.kill() } catch { /* The process may have already exited. */ }
    if (reason) send({ token: current.token, type: 'exit', reason })
  }

  return {
    async open(token, id, cols, rows, resolveCommand) {
      if (!tokenOK(token) || !sizeOK(cols, rows)) throw new UserError('Invalid terminal session.')
      if (active) throw new UserError('Disconnect the open terminal before starting another SSH session.')
      const current = { token, id, pending: 0, paused: false }
      active = current
      try {
        const command = await resolveCommand()
        if (active !== current) throw new UserError('The terminal was closed before SSH started.')
        if (!command) { active = undefined; return { demo: true } }
        if (!spawn) throw new UserError('The built-in terminal is unavailable. Reinstall the desktop dependencies or copy the SSH command.')
        const [file, ...args] = command
        const child = spawn(file, args, {
          name: 'xterm-256color', cols, rows, cwd: homedir(), env: { ...process.env, COLORTERM: 'truecolor' },
        })
        current.process = child
        child.onData((data) => {
          if (active !== current) return
          current.pending += data.length
          if (!current.paused && current.pending >= highWater) {
            current.paused = true
            child.pause()
          }
          send({ token, type: 'data', data })
        })
        child.onExit(({ exitCode, signal }) => {
          if (active !== current) return
          active = undefined
          send({ token, type: 'exit', exitCode, signal })
        })
        return { demo: false }
      } catch (error) {
        if (active === current) stop(current)
        if (!current.process && error?.code && ['ENOENT', 'EACCES'].includes(error.code)) throw new UserError('The SSH process could not start. Check the desktop dependencies in Settings.')
        throw error
      }
    },
    has(token) { return !!lookup(token)?.process },
    write(token, data) {
      if (typeof data !== 'string' || data.length > maxInput) throw new UserError('Terminal input is limited to 1 MiB at a time.')
      lookup(token)?.process?.write(data)
    },
    resize(token, cols, rows) {
      if (sizeOK(cols, rows)) lookup(token)?.process?.resize(cols, rows)
    },
    acknowledge(token, length) {
      const current = lookup(token)
      if (!current?.process || !Number.isSafeInteger(length) || length <= 0 || length > current.pending) return
      current.pending -= length
      if (current.paused && current.pending < highWater / 2) {
        current.paused = false
        current.process.resume()
      }
    },
    close(token) { stop(lookup(token), 'Disconnected.') },
    closeTarget(id, reason) { if (active?.id === id) stop(active, reason) },
    closeAll(reason) { stop(active, reason) },
  }
}
