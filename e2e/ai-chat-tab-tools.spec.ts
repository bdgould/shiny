import { test, expect } from '@playwright/test'
import { createServer, type Server } from 'http'
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { launchApp, type LaunchedApp } from './app'

// One stub server plays both the SPARQL endpoint and an OpenAI-compatible
// model. The model asks for the open query and the second page of its results;
// what the app sends back must be the editor text and the rows on screen.
interface ChatRequest {
  messages: Array<{ role: string; content: string | null; tool_call_id?: string }>
}

const QUERY = 'SELECT * WHERE { ?s ?p ?o }'
const ROWS = 45
const chatRequests: ChatRequest[] = []
let sparqlRequests = 0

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
      if (!req.url?.startsWith('/v1/')) {
        sparqlRequests += 1
        const bindings = Array.from({ length: ROWS }, (_, i) => ({
          s: { type: 'uri', value: `http://example.org/item${i}` },
        }))
        res.writeHead(200, { 'Content-Type': 'application/sparql-results+json' })
        res.end(JSON.stringify({ head: { vars: ['s'] }, results: { bindings } }))
        return
      }

      chatRequests.push(JSON.parse(raw) as ChatRequest)
      res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream' })
      const chunk = (delta: object, finish: string | null) =>
        `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
      if (chatRequests.length === 1) {
        const toolCall = (index: number, name: string, args: object) => ({
          index,
          id: `call-${index}`,
          type: 'function',
          function: { name, arguments: JSON.stringify(args) },
        })
        res.write(
          chunk(
            {
              tool_calls: [
                toolCall(0, 'getCurrentQuery', {}),
                toolCall(1, 'getQueryResults', { page: '2', pageSize: '20' }),
              ],
            },
            null
          )
        )
        res.write(chunk({}, 'tool_calls'))
      } else {
        res.write(chunk({ content: 'I read your results.' }, null))
        res.write(chunk({}, 'stop'))
      }
      res.end('data: [DONE]\n\n')
    })
  })
  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0

  const backendId = '3f2b8c1e-0000-4000-8000-00000000e2e3'
  seedDir = mkdtempSync(join(tmpdir(), 'shiny-e2e-seed-'))
  const config = join(seedDir, 'shiny-config.json')
  writeFileSync(
    config,
    JSON.stringify({
      backends: [
        {
          id: backendId,
          name: 'Stub endpoint',
          type: 'sparql-1.1',
          endpoint: `http://localhost:${port}/sparql`,
          authType: 'none',
          createdAt: 0,
          updatedAt: 0,
        },
      ],
      credentials: {},
      selectedBackendId: backendId,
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
        apiKey: 'test-key',
      })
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

test('the assistant reads the open query and pages through its results', async () => {
  const { window } = shiny

  const editor = window.locator('.monaco-editor').first()
  await expect(editor).toBeVisible()
  await editor.click()
  await window.keyboard.insertText(QUERY)
  await window.locator('.backend-select').selectOption({ label: 'Stub endpoint' })
  const execute = window.locator('.editor-controls .btn-primary', { hasText: 'Execute' })
  await expect(execute).toBeEnabled()
  await execute.click()
  await expect(window.locator('.results-section .results')).toBeVisible()

  await window.getByTitle('AI Support Agent').waitFor()
  if (!(await window.locator('.ai-panel').isVisible())) {
    await window.getByTitle('AI Support Agent').click()
  }
  await window.locator('.chat-textarea').fill('What is in my results?')
  await window.locator('.send-button').click()

  // Neither tool asks for approval; the conversation continues on its own.
  await expect(window.locator('.ai-panel')).toContainText('I read your results.')
  await expect(window.locator('.error-banner')).toHaveCount(0)
  await expect(window.locator('.ai-panel')).toContainText('Read Current Query')
  await expect(window.locator('.ai-panel')).toContainText('Read Query Results')

  expect(chatRequests).toHaveLength(2)
  const toolResult = (id: string) =>
    JSON.parse(chatRequests[1].messages.find((m) => m.tool_call_id === id)?.content ?? 'null')

  expect(toolResult('call-0')).toMatchObject({
    open: true,
    query: QUERY,
    queryType: 'SELECT',
    results: { status: 'available', totalRows: ROWS, queryChangedSinceRun: false },
  })

  const page = toolResult('call-1')
  expect(page).toMatchObject({
    available: true,
    type: 'select',
    totalRows: ROWS,
    page: 2,
    pageSize: 20,
    totalPages: 3,
    hasMore: true,
    count: 20,
  })
  expect(page.rows[0]).toEqual({ s: 'http://example.org/item20' })

  // Reading results never re-runs the query.
  expect(sparqlRequests).toBe(1)
})
