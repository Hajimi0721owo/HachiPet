// HachiPet Hooks 3 source "dsh": observe committed DSH session events and
// hand a tiny, text-free payload to HachiPet's existing hook script.
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_SCRIPT = path.resolve(HERE, '..', '..', 'tools', 'hachipet_hook.py')
const HEARTBEAT_EVENTS = new Set(['step/start', 'step/end', 'tool/call', 'tool/result'])

export const name = 'hachipet-dsh'
export const inject = []

export function apply(ctx, config = {}) {
  const script = config.hookScript || DEFAULT_SCRIPT
  const python = config.python || (process.platform === 'win32' ? 'python' : 'python3')
  let chain = Promise.resolve()
  let disposed = false
  let warned = false

  const emit = (payload) => {
    if (disposed) return
    const job = () => new Promise((resolve) => {
      if (disposed) return resolve()
      let child
      try {
        child = spawn(python, ['-I', '-S', '-B', script, 'dsh'], {
          windowsHide: true,
          stdio: ['pipe', 'ignore', 'pipe'],
        })
      } catch {
        return resolve()
      }
      let stderr = ''
      child.stderr.on('data', (chunk) => {
        if (stderr.length < 2000) stderr += chunk.toString()
      })
      child.on('error', () => resolve())
      child.on('close', (code) => {
        // Keep diagnostics free of session ids and event payloads.
        if (code && !warned) {
          warned = true
          console.warn(`[hachipet-dsh] hook exited ${code}: ${stderr.trim().slice(0, 200)}`)
        }
        resolve()
      })
      child.stdin.on('error', () => {})
      child.stdin.end(JSON.stringify(payload))
    })
    chain = chain.then(job, job)
  }

  // session/event is the post-commit feed. No transcript, prompt, tool arguments
  // or paths leave the host: only ids, turn number, event kind and end reason.
  ctx.on('session/event', (session, event) => {
    const header = session && session.header
    if (header && (header.origin === 'subagent' || (header.delegationDepth || 0) > 0)) return
    if (!event || !event.data) return
    let payload
    if (event.type === 'turn/start') {
      payload = { hook_event_name: 'turn/start', session_id: String(session.id), turn: event.data.turn }
    } else if (HEARTBEAT_EVENTS.has(event.type)) {
      payload = { hook_event_name: event.type, session_id: String(session.id), turn: event.data.turn }
    } else if (event.type === 'turn/end') {
      payload = {
        hook_event_name: 'turn/end',
        session_id: String(session.id),
        turn: event.data.turn,
        reason: event.data.reason && event.data.reason.kind ? event.data.reason.kind : 'unknown',
      }
    } else {
      return
    }
    emit(payload)
  })

  ctx.effect(() => () => {
    disposed = true
  })
}
