import { test, expect } from '@playwright/test'
import { createServer, type Server } from 'http'
import { launchApp, type LaunchedApp } from './app'

// A stub OpenAI-compatible endpoint. A long saved conversation must still get
// a reply: older turns are summarized (one non-streaming request) and the chat
// request that follows stays inside the configured context budget.
interface ChatRequest {
  model: string
  stream: boolean
  messages: Array<{ role: string; content: string | null }>
}

const requests: ChatRequest[] = []
const TURNS = 30
const BUDGET = 6000

let shiny: LaunchedApp
let server: Server

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors)
      res.end()
      return
    }
    let raw = ''
    req.on('data', (chunk) => (raw += chunk))
    req.on('end', () => {
      const body = JSON.parse(raw) as ChatRequest
      requests.push(body)
      if (body.stream) {
        res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream' })
        const chunk = (delta: object, finish: string | null) =>
          `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
        res.write(chunk({ content: 'Reply after compaction.' }, null))
        res.write(chunk({}, 'stop'))
        res.end('data: [DONE]\n\n')
      } else {
        res.writeHead(200, { ...cors, 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({ choices: [{ message: { content: 'Stub summary of earlier turns.' } }] })
        )
      }
    })
  })
  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0

  shiny = await launchApp()
  const { window } = shiny

  // Seed AI settings and a long conversation full of large tool results, then
  // reload so the stores pick them up.
  await window.evaluate(
    ({ port, turns, budget }) => {
      localStorage.setItem(
        'shiny:settings:ai',
        JSON.stringify({
          // The renderer's CSP only allows plain http to localhost.
          endpoint: `http://localhost:${port}/v1`,
          model: 'chat-model',
          apiKey: 'test-key',
          contextTokenBudget: budget,
          summaryModel: 'summary-model',
        })
      )
      const messages: unknown[] = []
      for (let i = 0; i < turns; i++) {
        messages.push(
          { id: `u${i}`, role: 'user', content: `Question ${i}`, timestamp: i },
          {
            id: `a${i}`,
            role: 'assistant',
            content: '',
            timestamp: i,
            toolCalls: [
              {
                id: `c${i}`,
                name: 'runSparqlQuery',
                arguments: { query: 'SELECT * WHERE { ?s ?p ?o }' },
                status: 'completed',
                result: { type: 'select' },
              },
            ],
          },
          {
            id: `t${i}`,
            role: 'tool',
            content: JSON.stringify({ type: 'select', data: 'x'.repeat(6000) }),
            timestamp: i,
            toolCallId: `c${i}`,
          },
          {
            id: `f${i}`,
            role: 'assistant', // Long answers: eliding tool results alone must not be enough to fit.
            content: `Answer ${i} ${'y'.repeat(1500)}`,
            timestamp: i,
          }
        )
      }
      localStorage.setItem('shiny:ai:conversation', JSON.stringify({ messages, lastUpdated: 0 }))
    },
    { port, turns: TURNS, budget: BUDGET }
  )
  await window.reload()
  await window.waitForLoadState('domcontentloaded')
})

test.afterAll(async () => {
  await shiny?.close()
  await new Promise<void>((resolve) => server?.close(() => resolve()))
})

test('a long conversation is compacted and still gets a reply', async () => {
  const { window } = shiny

  await window.getByTitle('AI Support Agent').waitFor()
  if (!(await window.locator('.ai-panel').isVisible())) {
    await window.getByTitle('AI Support Agent').click()
  }

  await window.locator('.chat-textarea').fill('One more question')
  await window.locator('.send-button').click()

  await expect(window.locator('.ai-panel')).toContainText('Reply after compaction.')
  await expect(window.locator('.error-banner')).toHaveCount(0)
  await expect(window.locator('.compaction-notice')).toContainText('as a summary')

  // One summary request with the summary model, then the chat request.
  expect(requests).toHaveLength(2)
  const [summary, chat] = requests
  expect(summary.stream).toBe(false)
  expect(summary.model).toBe('summary-model')
  expect(chat.stream).toBe(true)
  expect(chat.model).toBe('chat-model')
  expect(chat.messages[0].content).toContain('Stub summary of earlier turns.')
  expect(chat.messages[chat.messages.length - 1]).toEqual({
    role: 'user',
    content: 'One more question',
  })

  // Far fewer than the seeded turns go out, and the request respects the budget
  // (at about four characters per token).
  expect(chat.messages.length).toBeLessThan(TURNS * 4)
  const chars = chat.messages.reduce((n, m) => n + (m.content?.length ?? 0), 0)
  expect(chars / 4).toBeLessThan(BUDGET)
})
