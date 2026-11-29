import { test, expect } from '@playwright/test'
import { createServer, type Server } from 'http'
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { launchApp, type LaunchedApp } from './app'

// A stub OpenAI-compatible model asks for the app's settings. What comes back
// must be the settings the app actually holds, with the backends from the
// seeded store, and none of the secrets: not the API key, not URL credentials.
interface ChatRequest {
  messages: Array<{ role: string; content: string | null; tool_call_id?: string }>
}

const API_KEY = 'sk-e2e-do-not-leak'
const URL_PASSWORD = 'hunter2-e2e'
const ACTIVE_ID = '3f2b8c1e-0000-4000-8000-00000000e2e4'
const OTHER_ID = '3f2b8c1e-0000-4000-8000-00000000e2e5'
const chatRequests: ChatRequest[] = []

let shiny: LaunchedApp
let server: Server
let seedDir: string

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors)
      res.end()
      return
    }
    let raw = ''
    req.on('data', (chunk) => (raw += chunk))
    req.on('end', () => {
      chatRequests.push(JSON.parse(raw) as ChatRequest)
      res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream' })
      const chunk = (delta: object, finish: string | null) =>
        `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
      if (chatRequests.length === 1) {
        const toolCall = (index: number, args: object) => ({
          index,
          id: `call-${index}`,
          type: 'function',
          function: { name: 'getAppSettings', arguments: JSON.stringify(args) },
        })
        res.write(
          chunk({ tool_calls: [toolCall(0, {}), toolCall(1, { section: 'backends' })] }, null)
        )
        res.write(chunk({}, 'tool_calls'))
      } else {
        res.write(chunk({ content: 'I read your settings.' }, null))
        res.write(chunk({}, 'stop'))
      }
      res.end('data: [DONE]\n\n')
    })
  })
  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0

  seedDir = mkdtempSync(join(tmpdir(), 'shiny-e2e-seed-'))
  const config = join(seedDir, 'shiny-config.json')
  writeFileSync(
    config,
    JSON.stringify({
      backends: [
        {
          id: ACTIVE_ID,
          name: 'Active endpoint',
          type: 'sparql-1.1',
          endpoint: `http://localhost:${port}/sparql`,
          authType: 'none',
          createdAt: 0,
          updatedAt: 0,
        },
        {
          id: OTHER_ID,
          name: 'Secured endpoint',
          type: 'sparql-1.1',
          endpoint: `https://admin:${URL_PASSWORD}@graph.example.org/sparql`,
          authType: 'basic',
          allowInsecure: true,
          createdAt: 0,
          updatedAt: 0,
        },
      ],
      credentials: {},
      selectedBackendId: ACTIVE_ID,
      schemaVersion: 1,
    })
  )
  shiny = await launchApp({ seedFiles: { 'shiny-config.json': config } })

  await shiny.window.evaluate((port) => {
    localStorage.setItem(
      'shiny:settings:ai',
      JSON.stringify({
        // The renderer's CSP only allows plain http to localhost.
        endpoint: `http://localhost:${port}/v1`,
        model: 'chat-model',
        apiKey: 'sk-e2e-do-not-leak',
      })
    )
    localStorage.setItem(
      'shiny:settings:query',
      JSON.stringify({ connectionTimeout: 1234, queryTimeout: 5678, maxRetries: 2, retryDelay: 9 })
    )
    localStorage.setItem(
      'shiny:settings:prefix',
      JSON.stringify({ prefixes: [{ prefix: 'ex', namespace: 'http://example.org/' }] })
    )
    localStorage.setItem(
      'shiny:settings:query-context',
      JSON.stringify({ enabled: true, content: 'Always use LIMIT.' })
    )
  }, port)
  await shiny.window.reload()
  await shiny.window.waitForLoadState('domcontentloaded')
})

test.afterAll(async () => {
  await shiny?.close()
  await new Promise<void>((resolve) => server?.close(() => resolve()))
  if (seedDir) rmSync(seedDir, { recursive: true, force: true })
})

test('the assistant reads the app settings without seeing secrets', async () => {
  const { window } = shiny

  await expect(window.locator('.monaco-editor').first()).toBeVisible()
  await window.locator('.backend-select').selectOption({ label: 'Active endpoint' })

  await window.getByTitle('AI Support Agent').waitFor()
  if (!(await window.locator('.ai-panel').isVisible())) {
    await window.getByTitle('AI Support Agent').click()
  }
  await window.locator('.chat-textarea').fill('How is my app configured?')
  await window.locator('.send-button').click()

  // Reading settings needs no approval; the conversation continues on its own.
  await expect(window.locator('.ai-panel')).toContainText('I read your settings.')
  await expect(window.locator('.error-banner')).toHaveCount(0)
  await expect(window.locator('.ai-panel')).toContainText('Read App Settings')

  expect(chatRequests).toHaveLength(2)
  const toolMessages = chatRequests[1].messages.filter((m) => m.role === 'tool')
  const toolResult = (id: string) =>
    JSON.parse(toolMessages.find((m) => m.tool_call_id === id)?.content ?? 'null')

  // Nothing the model receives carries a secret.
  const everythingSent = JSON.stringify(chatRequests[1].messages)
  expect(everythingSent).not.toContain(API_KEY)
  expect(everythingSent).not.toContain(URL_PASSWORD)

  const all = toolResult('call-0')
  expect(all.query).toEqual({
    connectionTimeout: 1234,
    queryTimeout: 5678,
    maxRetries: 2,
    retryDelay: 9,
  })
  expect(all.ai).toMatchObject({
    endpoint: expect.stringMatching(/^http:\/\/localhost:\d+\/v1$/),
    model: 'chat-model',
    apiKeySet: true,
  })
  expect(all.ai).not.toHaveProperty('apiKey')
  expect(all.prefixes).toEqual([{ prefix: 'ex', namespace: 'http://example.org/' }])
  expect(all.queryContext).toMatchObject({ enabled: true, characters: 17 })
  expect(all.resultViews).toEqual({ select: 'table', construct: 'entity-table', ask: 'badge' })
  expect(all.formatting).toMatchObject({ keywordCase: 'uppercase' })
  expect(all.cache).toMatchObject({ enableAutocomplete: true })

  const { backends } = toolResult('call-1')
  expect(Object.keys(toolResult('call-1'))).toEqual(['backends', 'notes'])
  expect(backends).toHaveLength(2)
  expect(backends.find((b: { id: string }) => b.id === ACTIVE_ID)).toMatchObject({
    name: 'Active endpoint',
    authType: 'none',
    activeInCurrentTab: true,
  })
  expect(backends.find((b: { id: string }) => b.id === OTHER_ID)).toMatchObject({
    name: 'Secured endpoint',
    endpoint: 'https://graph.example.org/sparql',
    authType: 'basic',
    allowInsecure: true,
    activeInCurrentTab: false,
  })
})
