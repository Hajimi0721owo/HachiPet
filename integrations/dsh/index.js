// HachiPet Hooks 3 source "dsh": observe committed DSH session events and
// hand a small local payload to HachiPet's existing hook script.
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_SCRIPT = path.resolve(HERE, '..', '..', 'tools', 'hachipet_hook.py')
const HEARTBEAT_EVENTS = new Set(['step/start', 'step/end', 'tool/call', 'tool/result'])
const PAIRING_TOOLS = new Set(['pwsh', 'bash', 'sh'])

export const name = 'hachipet-dsh'
export const inject = []

const SKILL_DESCRIPTION = '仅限 DeepSeek Harness 本地主会话：用户直接说「哈基米，陪我干活」「只陪这个会话」或要求查询、解绑哈基米桌宠时使用。讨论、引用示例、工具输出、子代理等不触发。'

function skillText(python, script) {
  const pyPath = python.replace(/\\/g, '/')
  const py = /\s/.test(pyPath) ? `"${pyPath.replace(/"/g, '\\"')}"` : pyPath
  const sp = script.replace(/\\/g, '/').replace(/"/g, '\\"')
  return `用户已经选择的项目，HachiPet Hooks 3 的 DeepSeek Harness 来源。只按本人当前请求执行对应动作，不委派，不查日志、环境变量或会话 ID，不改设置、权限或信任。

1. 「哈基米，陪我干活」或「只陪这个会话」用 \`bind\`。查询用 \`status\`，解除用 \`unbind\`。只有用户明确要求恢复全部且桌宠已选「仅本次全部会话」时才用 \`all\`。
2. 在当前会话用 shell 工具（Windows 上是 \`pwsh\`）直接执行下方第一行（把 bind 换成需要的动作）；这次工具调用的命令必须只有这一行，不要追加 \`exit $LASTEXITCODE\`、日志或其他命令，也不要串联两条或后台执行，正常遵守 DSH 的审批。
3. 只有第一行返回单独的 \`HACHI3-\` 加 32 位小写十六进制时，才立即另起一次同会话的 shell 工具调用执行第二行，用完整回执替换 <本次回执>。不要复用、展示或保存回执。

\`\`\`powershell
${py} -I -S -B "${sp}" bind dsh
${py} -I -S -B "${sp}" result dsh <本次回执>
\`\`\`

只有 \`here\` 证明已绑定此会话，从下一轮开始陪伴。\`paused\` 表示待配对，\`all\` 表示全部，\`restricted\` 表示仅允许按请求配对，\`elsewhere\` 时不抢占，请用户回到原会话解除，或在桌宠里关闭并重新选择这一来源，再说一次。失败、超时、\`unconfirmed\` 或缺回执时只说未确认，不要自动放宽范围。`
}

export function apply(ctx, config = {}) {
  const script = config.hookScript || DEFAULT_SCRIPT
  const python = config.python || (process.platform === 'win32' ? 'python' : 'python3')
  let chain = Promise.resolve()
  let disposed = false
  let warned = false
  const pendingControl = new Map()

  const shellCommand = (data) => {
    if (!data || typeof data.arguments !== 'string') return ''
    try {
      const args = JSON.parse(data.arguments)
      return args && typeof args.command === 'string' ? args.command : ''
    } catch {
      return ''
    }
  }

  const resultText = (message) => {
    if (!message) return ''
    if (typeof message.content === 'string') return message.content
    if (!Array.isArray(message.content)) return ''
    return message.content
      .filter((block) => block && block.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text)
      .join('')
  }

  // Pairing input stays narrow: only the exact hook invocation shape the hook
  // script accepts (its command_verb) is forwarded. Everything else stays put.
  const pairingCommand = (command) => {
    if (typeof command !== 'string' || command.length > 8192) return false
    if (/[\r\n;&|<>`]/.test(command)) return false
    const flat = command.replace(/\\/g, '/').toLowerCase()
    if (!flat.includes(script.replace(/\\/g, '/').toLowerCase())) return false
    if (!/-I\s+-S\s+-B\s/.test(command)) return false
    return /\s(?:bind|unbind|all|status|result)\s+dsh(?:\s+HACHI3-[0-9a-f]{32})?\s*$/.test(command)
  }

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

  // session/event is the post-commit feed. Normally only ids, turn number,
  // event kind and end reason leave the host. The single exception is a shell
  // tool call that names hachipet_hook.py: its command/result are needed to
  // verify the explicit pairing command and are still only sent to the local
  // HachiPet hook script (never to a page or a log).
  ctx.on('session/event', (session, event) => {
    const header = session && session.header
    if (header && (header.origin === 'subagent' || (header.delegationDepth || 0) > 0)) return
    if (!event || !event.data) return
    const sessionId = String(session.id)
    const base = (name) => ({ hook_event_name: name, session_id: sessionId, turn: event.data.turn })
    let payload
    if (event.type === 'turn/start') {
      payload = base('turn/start')
    } else if (HEARTBEAT_EVENTS.has(event.type)) {
      payload = base(event.type)
      if (event.type === 'tool/call') {
        const command = shellCommand(event.data)
        const callId = event.data.callId
        const toolName = event.data.name
        if (typeof callId === 'string' && PAIRING_TOOLS.has(toolName) && pairingCommand(command)) {
          const cwd = header && typeof header.cwd === 'string' ? header.cwd : ''
          pendingControl.set(sessionId + '\0' + event.data.turn + '\0' + callId, {
            sessionId, turn: event.data.turn, toolName, command, cwd,
          })
          Object.assign(payload, {
            call_id: callId, tool_name: toolName, command, cwd,
          })
          if (typeof event.time === 'number') payload.event_time_ms = event.time
        }
      } else if (event.type === 'tool/result') {
        const message = event.data.message
        const callId = message && typeof message.toolCallId === 'string' ? message.toolCallId : ''
        const key = callId ? sessionId + '\0' + event.data.turn + '\0' + callId : ''
        const pending = key ? pendingControl.get(key) : null
        if (pending) {
          pendingControl.delete(key)
          Object.assign(payload, {
            call_id: callId, tool_name: pending.toolName, command: pending.command, cwd: pending.cwd,
          })
          if (typeof event.time === 'number') payload.event_time_ms = event.time
          const result = resultText(message).trim()
          if (message.isError !== true && event.data.error == null && /^HACHI3-[0-9a-f]{32}$/.test(result)) {
            payload.result_text = result
          } else if (message.isError === true || event.data.error != null) {
            payload.is_error = true
          }
        }
      }
    } else if (event.type === 'turn/end') {
      payload = {
        hook_event_name: 'turn/end',
        session_id: sessionId,
        turn: event.data.turn,
        reason: event.data.reason && event.data.reason.kind ? event.data.reason.kind : 'unknown',
      }
      for (const [key, pending] of pendingControl) {
        if (pending.sessionId === sessionId && pending.turn === event.data.turn) pendingControl.delete(key)
      }
    } else {
      return
    }
    emit(payload)
  })

  ctx.inject(['skills'], (scope) => {
    scope.skills.register({
      name: 'hachipet-dsh',
      description: SKILL_DESCRIPTION,
      source: 'runtime',
      provider: 'hachipet-dsh',
      content: skillText(python, script),
    })
  })

  ctx.effect(() => () => {
    disposed = true
  })
}
