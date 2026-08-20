import http from 'node:http'
import { appendFileSync, writeFileSync } from 'node:fs'

const PORT = Number(process.env.MOCK_PORT ?? 3099)
const LOG = process.env.MOCK_LOG ?? '/tmp/mock-llm-server.log'
const DEFINITION_ID = process.env.MOCK_DEFINITION_ID ?? '11111111-1111-4111-8111-111111111111'
const DEFINITION_2_ID = process.env.MOCK_DEFINITION_2_ID ?? '22222222-2222-4222-8222-222222222222'
const DEFINITION_3_ID = process.env.MOCK_DEFINITION_3_ID ?? '33333333-3333-4333-8333-333333333333'
const DEFINITION_4_ID = process.env.MOCK_DEFINITION_4_ID ?? '44444444-4444-4444-8444-444444444444'
const DEFINITION_5_ID = process.env.MOCK_DEFINITION_5_ID ?? '55555555-5555-4555-8555-555555555555'
const DEFINITION_6_ID = process.env.MOCK_DEFINITION_6_ID ?? '66666666-6666-4666-8666-666666666666'
writeFileSync(LOG, '')
const requests = []
const triggered = new Set()
let requestCount = 0

function sse(res, chunks) {
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  })
  for (const chunk of chunks) {
    res.write(`data: ${JSON.stringify(chunk)}\n\n`)
  }
  res.write('data: [DONE]\n\n')
  res.end()
}

function contentText(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.map((block) => typeof block === 'string' ? block : (block?.text ?? '')).join('\n')
}

function hasToolResult(messages) {
  return messages.some((message) => message.role === 'tool'
    || message.role === 'toolResult'
    || (Array.isArray(message.content) && message.content.some((block) => block?.type === 'tool-result' || block?.type === 'toolResult')))
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/state') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ requests, triggered: [...triggered] }))
    return
  }
  if (req.method !== 'POST' || !req.url.endsWith('/chat/completions')) {
    res.writeHead(404, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: { message: 'not found' } }))
    return
  }
  let body = ''
  req.on('data', (chunk) => { body += chunk })
  req.on('end', () => {
    let payload
    try { payload = JSON.parse(body) } catch {
      res.writeHead(400, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'bad json' } }))
      return
    }
    const id = `req-${++requestCount}`
    const model = payload.model ?? 'mock-model'
    const toolNames = Array.isArray(payload.tools) ? payload.tools.map((tool) => tool.function?.name ?? tool.name).filter(Boolean) : []
    const messages = Array.isArray(payload.messages) ? payload.messages : []
    const systemText = messages.filter((message) => message.role === 'system').map((message) => contentText(message.content)).join('\n')
    const userText = messages.filter((message) => message.role === 'user').map((message) => contentText(message.content)).join('\n')
    const toolResult = hasToolResult(messages)
    const childKind = systemText.includes('You are a careful code reviewer.')
      ? 'reviewer'
      : systemText.includes('You are a skill specialist.')
        ? 'skill-specialist'
        : systemText.includes('You are a mode tester.')
          ? 'mode-tester'
          : systemText.includes('You are an inherited mode tester.')
            ? 'inherited-mode-tester'
            : systemText.includes('You are a recursive specialist.')
              ? 'recursive-specialist'
              : systemText.includes('You are a depth chain tester.')
                ? 'depth-chain-tester'
                : null
    const isChild = childKind !== null
    // A child in the depth-chain scenario keeps delegating (its prompt is
    // 'depth chain step'), so the chain can grow to the hard depth limit.
    const trigger = !toolResult && toolNames.includes('delegate_agent')
      ? isChild
        ? userText.includes('depth chain step') ? 'chain' : null
        : userText.includes('depth chain smoke') ? 'chain-root'
          : userText.includes('skills smoke') ? 'second' : userText.includes('inherited PTC smoke') ? 'fourth' : userText.includes('recursive smoke') ? 'fifth' : userText.includes('mode smoke') ? 'third' : userText.includes('delegate_agent') && userText.includes('smoke test') ? 'first' : null
      : null
    const callDefinition = trigger === 'first' && !triggered.has('first')
      ? DEFINITION_ID
      : trigger === 'second' && !triggered.has('second')
        ? DEFINITION_2_ID
        : trigger === 'third' && !triggered.has('third')
          ? DEFINITION_3_ID
          : trigger === 'fourth' && !triggered.has('fourth')
            ? DEFINITION_4_ID
            : trigger === 'fifth' && !triggered.has('fifth')
              ? DEFINITION_5_ID
            : trigger === 'chain-root' || trigger === 'chain'
              ? DEFINITION_6_ID
              : null
    if (callDefinition !== null && trigger !== 'chain-root' && trigger !== 'chain') triggered.add(trigger)
    requests.push({ id, toolNames, isChild, childKind, toolResult, trigger, callDefinition })
    appendFileSync(LOG, `${id} tools=${JSON.stringify(toolNames)} child=${childKind ?? 'root'} toolResult=${toolResult} trigger=${trigger ?? '-'} call=${callDefinition ?? '-'}\n`)

    if (callDefinition !== null) {
      const args = JSON.stringify({
        definition_id: callDefinition,
        description: 'integration test',
        prompt: trigger === 'chain-root' || trigger === 'chain'
          ? 'depth chain step'
          : 'Reply with the exact text SPECIALIST_OK',
        ...(trigger === 'third' || trigger === 'fourth' ? { mode: 'code' } : {}),
      })
      sse(res, [
        { id, object: 'chat.completion.chunk', model, choices: [{ index: 0, delta: { role: 'assistant', content: null, tool_calls: [{ index: 0, id: `call_${trigger}`, type: 'function', function: { name: 'delegate_agent', arguments: '' } }] }, finish_reason: null }] },
        { id, object: 'chat.completion.chunk', model, choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: args } }] }, finish_reason: null }] },
        { id, object: 'chat.completion.chunk', model, choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] },
      ])
      return
    }

    const text = isChild ? 'SPECIALIST_OK' : toolResult
      ? 'delegate_agent call completed; the child replied SPECIALIST_OK'
      : `delegate_agent call completed with ${callDefinition ?? 'plain reply'}`
    sse(res, [
      { id, object: 'chat.completion.chunk', model, choices: [{ index: 0, delta: { role: 'assistant', content: text }, finish_reason: null }] },
      { id, object: 'chat.completion.chunk', model, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
    ])
  })
})

server.listen(PORT, '127.0.0.1', () => {
  appendFileSync(LOG, `listening on ${PORT}\n`)
  process.stdout.write(`mock-llm listening on ${PORT}\n`)
})

process.on('SIGTERM', () => server.close(() => process.exit(0)))
process.on('SIGINT', () => server.close(() => process.exit(0)))
