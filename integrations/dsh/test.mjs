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
    apply({
      on(type, cb) { if (type === 'session/event') handler = cb },
      effect(fn) { dispose = fn() },
    }, { hookScript: script, python: process.env.PYTHON || 'python' })
    assert.equal(typeof handler, 'function')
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
