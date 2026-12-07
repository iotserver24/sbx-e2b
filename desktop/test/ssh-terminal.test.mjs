import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSshTerminal } from '../ssh-terminal.mjs'

const token = '123e4567-e89b-12d3-a456-426614174000'
const other = '123e4567-e89b-12d3-a456-426614174001'

function harness(command = ['/usr/bin/ssh', 'root@fixture']) {
  const messages = []
  const spawned = []
  let data, exit
  const child = {
    writes: [], resizes: [], paused: 0, resumed: 0, killed: false,
    write(value) { this.writes.push(value) },
    resize(cols, rows) { this.resizes.push([cols, rows]) },
    pause() { this.paused++ },
    resume() { this.resumed++ },
    kill() { this.killed = true },
    onData(handler) { data = handler },
    onExit(handler) { exit = handler },
  }
  const terminal = createSshTerminal({
    spawn: (file, args, options) => {
      spawned.push({ file, args, options })
      return child
    },
    send: (message) => messages.push(message),
  })
  return {
    terminal, messages, spawned, child,
    emit: (value) => data(value),
    finish: (exitCode) => exit({ exitCode, signal: 0 }),
    open: (overrides = {}) => terminal.open(overrides.token ?? token, 'fixture', overrides.cols ?? 100, overrides.rows ?? 30, async () => 'command' in overrides ? overrides.command : command),
  }
}

test('runs the exact SSH command in a sized PTY and paces large output with acknowledgements', async () => {
  const h = harness()
  assert.deepEqual(await h.open(), { demo: false })
  assert.equal(h.spawned.length, 1)
  assert.deepEqual(h.spawned[0].args, ['root@fixture'])
  assert.equal(h.spawned[0].options.cols, 100)
  assert.equal(h.spawned[0].options.rows, 30)
  assert.equal(h.spawned[0].options.name, 'xterm-256color')
  assert.equal(h.terminal.has(token), true)

  h.emit('prompt$ ')
  assert.deepEqual(h.messages.at(-1), { token, type: 'data', data: 'prompt$ ' })
  h.terminal.write(token, 'ls\n')
  assert.deepEqual(h.child.writes, ['ls\n'])

  h.emit('x'.repeat(300_000))
  assert.equal(h.child.paused, 1)
  h.terminal.acknowledge(token, 300_000)
  assert.equal(h.child.resumed, 1)
  assert.equal(h.child.paused, 1)
  h.terminal.acknowledge(token, 10_000_000)

  h.terminal.resize(token, 120, 40)
  assert.deepEqual(h.child.resizes, [[120, 40]])
  h.finish(0)
  assert.deepEqual(h.messages.at(-1), { token, type: 'exit', exitCode: 0, signal: 0 })
  assert.equal(h.terminal.has(token), false)
})

test('rejects invalid sessions and a second concurrent terminal', async () => {
  const h = harness()
  await assert.rejects(h.open({ token: '../escape' }), /Invalid terminal session/)
  await assert.rejects(h.open({ cols: 1 }), /Invalid terminal session/)
  await assert.rejects(h.open({ rows: 5000 }), /Invalid terminal session/)
  assert.equal(h.spawned.length, 0)
  await h.open()
  await assert.rejects(h.open({ token: other }), /Disconnect the open terminal/)
  assert.equal(h.spawned.length, 1)
})

test('closes only the matching sandbox and reports the reason', async () => {
  const h = harness()
  await h.open()
  h.terminal.closeTarget('someone-else', 'Nope.')
  assert.equal(h.child.killed, false)
  h.terminal.closeTarget('fixture', 'The sandbox was paused.')
  assert.equal(h.child.killed, true)
  assert.deepEqual(h.messages.at(-1), { token, type: 'exit', reason: 'The sandbox was paused.' })
  assert.equal(h.terminal.has(token), false)
  h.terminal.close(token)
  assert.equal(h.messages.filter((message) => message.type === 'exit').length, 1)
})

test('demo mode never starts a process', async () => {
  const h = harness()
  assert.deepEqual(await h.open({ command: null }), { demo: true })
  assert.equal(h.spawned.length, 0)
  assert.equal(h.terminal.has(token), false)
})
