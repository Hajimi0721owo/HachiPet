// Run with: node --test integrations/dsh/test.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { apply } from './index.js'

const recorder = [
  'import os, sys',
  'open(os.environ["HACHI_TEST_OUT"], "ab").write(sys.stdin.buffer.read() + b"\\n")',
].join('\n')

test('session events become compact, ordered hook payloads; subagents are ignored', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'hachipet-dsh-test-'))
  const out = path.join(dir, 'payloads.jsonl')
  const script = path.join(dir, 'record.py')
  writeFileSync(script, recorder)
  process.env.HACHI_TEST_OUT = out
  try {
    let handler
    let dispose
    let skill
    apply({
      on(type, cb) { if (type === 'session/event') handler = cb },
      effect(fn) { dispose = fn() },
      inject(_names, cb) { cb({ skills: { register(value) { skill = value } } }) },
    }, { hookScript: script, python: process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3') })
    assert.equal(typeof handler, 'function')
    assert.equal(skill.name, 'hachipet-dsh')
    assert.equal(skill.source, 'runtime')
    assert.match(skill.description, /陪我干活/)
    assert.match(skill.content, / bind dsh\n/)
    assert.match(skill.content, / result dsh <本次回执>/)
    if (!process.env.PYTHON) assert.match(skill.content,
      process.platform === 'win32' ? /\npython -I -S -B / : /\npython3 -I -S -B /)
    const main = { id: 'synthetic-main', header: { delegationDepth: 0 } }
    const child = { id: 'synthetic-child', header: { origin: 'subagent', delegationDepth: 1 } }
    const send = (type, data, session = main) => handler(session, { type, data })
    send('turn/start', { turn: 7 })
    send('step/start', { turn: 7, step: 0 })
    send('tool/call', { turn: 7, step: 0 })
    send('tool/result', { turn: 7, step: 0 })
    send('turn/end', { turn: 7, reason: { kind: 'completed' } })
    send('turn/start', { turn: 8 })
    send('turn/end', { turn: 8, reason: { kind: 'aborted', reason: { kind: 'user' } } })
    send('turn/start', { turn: 9 }, child)
    send('step/start', { turn: 7, step: 1 }, { id: 'other', header: { delegationDepth: 0 } })

    const deadline = Date.now() + 15000
    let lines = []
    while (Date.now() < deadline) {
      try { lines = readFileSync(out, 'utf8').trim().split('\n').filter(Boolean) } catch {}
      if (lines.length >= 8) break
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    const rows = lines.map((line) => JSON.parse(line))
    assert.deepEqual(rows.map((row) => row.hook_event_name), [
      'turn/start', 'step/start', 'tool/call', 'tool/result', 'turn/end',
      'turn/start', 'turn/end', 'step/start',
    ])
    assert.equal(rows[0].session_id, 'synthetic-main')
    assert.equal(rows[0].turn, 7)
    assert.equal(rows[4].reason, 'completed')
    assert.equal(rows[6].reason, 'aborted')
    assert.equal(rows[7].session_id, 'other')
    assert.ok(rows.every((row) => Object.keys(row).every((key) =>
      ['hook_event_name', 'session_id', 'turn', 'reason'].includes(key))))
    assert.ok(lines.every((line) => !line.includes('synthetic-child')))
    dispose?.()
  } finally {
    delete process.env.HACHI_TEST_OUT
    rmSync(dir, { recursive: true, force: true })
  }
})

test('only the pairing command and its result carry shell/control fields', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'hachipet-dsh-test-'))
  const out = path.join(dir, 'payloads.jsonl')
  const script = path.join(dir, 'record.py')
  writeFileSync(script, recorder)
  process.env.HACHI_TEST_OUT = out
  try {
    let handler
    let dispose
    apply({
      on(type, cb) { if (type === 'session/event') handler = cb },
      effect(fn) { dispose = fn() },
      inject(_names, cb) { cb({ skills: { register() {} } }) },
    }, { hookScript: script, python: process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3') })
    const main = { id: 'synthetic-main', header: { delegationDepth: 0, cwd: 'C:/synthetic-project' } }
    const send = (type, data, extra = {}) => handler(main, { type, data, ...extra })
    const command = 'python -I -S -B "' + script.replace(/\\/g, '/') + '" bind dsh'
    const ticket = 'HACHI3-' + 'a'.repeat(32)
    send('turn/start', { turn: 11 })
    send('tool/call', { turn: 11, step: 0, callId: 'call-ok', name: 'pwsh', arguments: JSON.stringify({ command }) }, { time: 1700000000000 })
    send('tool/call', { turn: 11, step: 0, callId: 'call-plain', name: 'pwsh', arguments: JSON.stringify({ command: 'echo hi' }) })
    send('tool/call', { turn: 11, step: 0, callId: 'call-read', name: 'pwsh', arguments: JSON.stringify({ command: 'Get-Content ' + JSON.stringify(script) }) })
    send('tool/result', { turn: 11, step: 0, message: {
      toolCallId: 'call-ok', isError: false, content: [{ type: 'text', text: ticket + '\r\n' }],
    } }, { time: 1700000000200 })
    send('tool/result', { turn: 11, step: 0, message: {
      toolCallId: 'call-plain', isError: false, content: [{ type: 'text', text: 'hi' }],
    } })
    send('tool/result', { turn: 11, step: 0, message: {
      toolCallId: 'call-read', isError: false, content: [{ type: 'text', text: 'file content stays local' }],
    } })
    send('turn/end', { turn: 11, reason: { kind: 'completed' } })

    const deadline = Date.now() + 15000
    let lines = []
    while (Date.now() < deadline) {
      try { lines = readFileSync(out, 'utf8').trim().split('\n').filter(Boolean) } catch {}
      if (lines.length >= 8) break
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    const rows = lines.map((line) => JSON.parse(line))
    const base = ['hook_event_name', 'session_id', 'turn']
    assert.deepEqual(Object.keys(rows[0]).sort(), [...base].sort())
    const call = rows[1]
    assert.equal(call.call_id, 'call-ok')
    assert.equal(call.tool_name, 'pwsh')
    assert.equal(call.command, command)
    assert.equal(call.cwd, 'C:/synthetic-project')
    assert.equal(call.event_time_ms, 1700000000000)
    const plain = rows[2]
    assert.deepEqual(Object.keys(plain).sort(), [...base].sort())
    const read = rows[3]
    assert.deepEqual(Object.keys(read).sort(), [...base].sort())
    const result = rows[4]
    assert.equal(result.call_id, 'call-ok')
    assert.equal(result.result_text, ticket)
    assert.equal(result.command, command)
    assert.equal(result.event_time_ms, 1700000000200)
    const plainResult = rows[5]
    assert.deepEqual(Object.keys(plainResult).sort(), [...base].sort())
    const readResult = rows[6]
    assert.deepEqual(Object.keys(readResult).sort(), [...base].sort())
    assert.ok(lines.every((line) => !line.includes('echo hi')))
    assert.ok(lines.every((line) => !line.includes('file content stays local')))
    dispose?.()
  } finally {
    delete process.env.HACHI_TEST_OUT
    rmSync(dir, { recursive: true, force: true })
  }
})
