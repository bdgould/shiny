import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  buildSystemPrompt,
  messagesToOpenAI,
  streamChatCompletion,
  continueWithToolResults,
} from '../aiChatService'
import { aiTools } from '../aiTools'
import type { ChatMessage, ConversationContext } from '../../../types/aiChat'

const emptyContext: ConversationContext = { currentQuery: '', backend: null, ontology: null }

function setAISettings(settings: Record<string, unknown>) {
  localStorage.setItem('shiny:settings:ai', JSON.stringify(settings))
}

/** Build a fetch Response whose body streams the given text chunks */
function streamResponse(chunks: string[]) {
  const encoder = new TextEncoder()
  let i = 0
  return {
    ok: true,
    status: 200,
    body: {
      getReader: () => ({
        read: async () =>
          i < chunks.length
            ? { done: false, value: encoder.encode(chunks[i++]) }
            : { done: true, value: undefined },
      }),
    },
  }
}

function sse(obj: unknown): string {
  return `data: ${JSON.stringify(obj)}\n\n`
}

function delta(d: Record<string, unknown>, finish: string | null = null) {
  return sse({ choices: [{ index: 0, delta: d, finish_reason: finish }] })
}

async function collect<T>(gen: AsyncGenerator<T>): Promise<T[]> {
  const out: T[] = []
  for await (const e of gen) out.push(e)
  return out
}

describe('aiChatService', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    localStorage.clear()
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  describe('buildSystemPrompt', () => {
    it('includes the base instructions and nothing contextual when context is empty', () => {
      const p = buildSystemPrompt(emptyContext)
      expect(p).toContain('SPARQL query assistant')
      expect(p).toContain('runSparqlQuery tool requires user approval')
      expect(p).not.toContain('getQueryContext')
      expect(p).not.toContain('RESPONSE LENGTH')
      expect(p).not.toContain('## Current Query')
      expect(p).not.toContain('## Connected Backend')
      expect(p).not.toContain('## Ontology Cache')
    })

    it('mentions the query context tool when enabled', () => {
      localStorage.setItem(
        'shiny:settings:query-context',
        JSON.stringify({ enabled: true, content: 'x' })
      )
      const p = buildSystemPrompt(emptyContext)
      expect(p.match(/getQueryContext/g)).toHaveLength(2)
    })

    it('adds response length guidance', () => {
      const p = buildSystemPrompt(emptyContext, 1000)
      expect(p).toContain('approximately 1000 tokens (~750 words)')
    })

    it('includes query, backend and ontology context', () => {
      const p = buildSystemPrompt({
        currentQuery: 'SELECT * WHERE { ?s ?p ?o }',
        backend: { name: 'Local', type: 'graphdb', endpoint: 'http://localhost:7200' },
        ontology: {
          classCount: 5,
          propertyCount: 3,
          individualCount: 1,
          namespaces: ['ex', 'foaf'],
        },
      })
      expect(p).toContain('```sparql\nSELECT * WHERE { ?s ?p ?o }\n```')
      expect(p).toContain('- Name: Local')
      expect(p).toContain('- Type: graphdb')
      expect(p).toContain('- Endpoint: http://localhost:7200')
      expect(p).toContain('- Classes: 5')
      expect(p).toContain('- Properties: 3')
      expect(p).toContain('- Individuals: 1')
      expect(p).toContain('- Available prefixes: ex, foaf')
    })

    it('omits prefixes line when there are no namespaces', () => {
      const p = buildSystemPrompt({
        ...emptyContext,
        ontology: { classCount: 0, propertyCount: 0, individualCount: 0, namespaces: [] },
      })
      expect(p).toContain('## Ontology Cache')
      expect(p).not.toContain('Available prefixes')
    })
  })

  describe('messagesToOpenAI', () => {
    it('converts user, assistant (with tool calls) and tool messages', () => {
      const messages: ChatMessage[] = [
        { id: '1', role: 'user', content: 'hi', timestamp: 1 },
        {
          id: '2',
          role: 'assistant',
          content: '',
          timestamp: 2,
          toolCalls: [
            { id: 'tc1', name: 'searchOntology', arguments: { query: 'x' }, status: 'completed' },
          ],
        },
        { id: '3', role: 'tool', content: '{"ok":true}', timestamp: 3, toolCallId: 'tc1' },
        { id: '4', role: 'assistant', content: 'done', timestamp: 4, toolCalls: [] },
      ]
      expect(messagesToOpenAI(messages)).toEqual([
        { role: 'user', content: 'hi' },
        {
          role: 'assistant',
          content: null,
          tool_calls: [
            {
              id: 'tc1',
              type: 'function',
              function: { name: 'searchOntology', arguments: '{"query":"x"}' },
            },
          ],
        },
        { role: 'tool', content: '{"ok":true}', tool_call_id: 'tc1' },
        { role: 'assistant', content: 'done' },
      ])
    })

    it('drops assistant turns with neither content nor tool calls', () => {
      const messages: ChatMessage[] = [
        { id: '1', role: 'user', content: 'hi', timestamp: 1 },
        { id: '2', role: 'assistant', content: '', timestamp: 2 },
        { id: '3', role: 'user', content: 'again', timestamp: 3 },
      ]
      expect(messagesToOpenAI(messages)).toEqual([
        { role: 'user', content: 'hi' },
        { role: 'user', content: 'again' },
      ])
    })
  })

  describe('streamChatCompletion', () => {
    const userMsg: ChatMessage[] = [{ id: '1', role: 'user', content: 'hello', timestamp: 0 }]

    it('errors without calling the API when no API key is configured', async () => {
      const events = await collect(streamChatCompletion(userMsg, emptyContext))
      expect(events).toEqual([{ type: 'error', error: 'API key not configured' }])
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('sends a streaming request with system prompt, tools and settings', async () => {
      setAISettings({
        endpoint: 'https://ai.example.com/',
        model: 'm1',
        apiKey: 'sk-1',
        temperature: 0,
        maxTokens: 256,
      })
      fetchMock.mockResolvedValue(streamResponse([]))

      await collect(streamChatCompletion(userMsg, emptyContext))

      const [url, init] = fetchMock.mock.calls[0]
      expect(url).toBe('https://ai.example.com/v1/chat/completions')
      expect(init.method).toBe('POST')
      expect(init.headers.Authorization).toBe('Bearer sk-1')
      const body = JSON.parse(init.body)
      expect(body.model).toBe('m1')
      expect(body.stream).toBe(true)
      expect(body.temperature).toBe(0)
      expect(body.max_tokens).toBe(256)
      expect(body.tools).toEqual(aiTools)
      expect(body.messages[0].role).toBe('system')
      expect(body.messages[0].content).toContain('approximately 256 tokens')
      expect(body.messages[1]).toEqual({ role: 'user', content: 'hello' })
    })

    it('falls back to default temperature/maxTokens when not set', async () => {
      setAISettings({ apiKey: 'k', temperature: null, maxTokens: null })
      fetchMock.mockResolvedValue(streamResponse([]))
      await collect(streamChatCompletion(userMsg, emptyContext))
      const body = JSON.parse(fetchMock.mock.calls[0][1].body)
      expect(body.temperature).toBe(0.7)
      expect(body.max_tokens).toBe(2000)
    })

    it('yields accumulated content deltas then done', async () => {
      setAISettings({ apiKey: 'k' })
      fetchMock.mockResolvedValue(
        streamResponse([
          delta({ role: 'assistant' }),
          delta({ content: 'Hel' }),
          // A message split across two network chunks
          'data: {"choices":[{"index":0,"delta":{"content":"lo"},',
          '"finish_reason":null}]}\n\n',
          delta({}, 'stop'),
          'data: [DONE]\n\n',
        ])
      )
      const events = await collect(streamChatCompletion(userMsg, emptyContext))
      expect(events).toEqual([
        { type: 'content', content: 'Hel' },
        { type: 'content', content: 'Hello' },
        { type: 'done' },
      ])
    })

    it('assembles streamed tool calls and marks approval status', async () => {
      setAISettings({ apiKey: 'k' })
      fetchMock.mockResolvedValue(
        streamResponse([
          delta({
            tool_calls: [
              { index: 0, id: 'call_a', function: { name: 'searchOntology', arguments: '{"que' } },
            ],
          }),
          delta({ tool_calls: [{ index: 0, function: { arguments: 'ry":"person"}' } }] }),
          delta({
            tool_calls: [
              { index: 1, function: { name: 'runSparqlQuery', arguments: '' } },
              { index: 1, id: 'call_b', function: { arguments: '{"query":"ASK {}"}' } },
            ],
          }),
          delta({}, 'tool_calls'),
        ])
      )
      const events = await collect(streamChatCompletion(userMsg, emptyContext))
      expect(events).toEqual([
        {
          type: 'tool_calls',
          toolCalls: [
            {
              id: 'call_a',
              name: 'searchOntology',
              arguments: { query: 'person' },
              status: 'approved',
            },
            {
              id: 'call_b',
              name: 'runSparqlQuery',
              arguments: { query: 'ASK {}' },
              status: 'pending',
            },
          ],
        },
        { type: 'done' },
      ])
    })

    it('uses empty arguments when tool call JSON is malformed', async () => {
      setAISettings({ apiKey: 'k' })
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      fetchMock.mockResolvedValue(
        streamResponse([
          delta({
            tool_calls: [
              { index: 0, id: 'c', function: { name: 'getClassDetails', arguments: '{' } },
            ],
          }),
          delta({}, 'tool_calls'),
        ])
      )
      const events = await collect(streamChatCompletion(userMsg, emptyContext))
      expect((events[0] as any).toolCalls[0].arguments).toEqual({})
      expect(warn).toHaveBeenCalledWith('Failed to parse tool call arguments:', '{')
    })

    it('skips malformed SSE chunks, empty choices and non-data lines', async () => {
      setAISettings({ apiKey: 'k' })
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      fetchMock.mockResolvedValue(
        streamResponse([
          ': keep-alive comment\n',
          'data: {broken\n',
          sse({ choices: [] }),
          delta({ content: 'ok' }),
        ])
      )
      const events = await collect(streamChatCompletion(userMsg, emptyContext))
      expect(events).toEqual([{ type: 'content', content: 'ok' }, { type: 'done' }])
      expect(warn).toHaveBeenCalledWith('Failed to parse SSE chunk:', '{broken', expect.anything())
    })

    it('surfaces errors the server sends inside the stream', async () => {
      setAISettings({ apiKey: 'k' })
      fetchMock.mockResolvedValue(
        streamResponse([sse({ error: { message: 'context length exceeded' } })])
      )
      const events = await collect(streamChatCompletion(userMsg, emptyContext))
      expect(events).toEqual([{ type: 'error', error: 'context length exceeded' }])
    })

    it('uses a generic message for an in-stream error without one', async () => {
      setAISettings({ apiKey: 'k' })
      fetchMock.mockResolvedValue(streamResponse([sse({ error: {} })]))
      const events = await collect(streamChatCompletion(userMsg, emptyContext))
      expect(events).toEqual([{ type: 'error', error: 'API error during streaming' }])
    })

    it('reports an empty response with its finish reason', async () => {
      setAISettings({ apiKey: 'k' })
      fetchMock.mockResolvedValue(streamResponse([delta({}, 'length')]))
      const events = await collect(streamChatCompletion(userMsg, emptyContext))
      expect(events).toEqual([
        { type: 'error', error: 'The model returned an empty response (finish reason: length).' },
      ])
    })

    it('reports an empty response when the stream carries nothing', async () => {
      setAISettings({ apiKey: 'k' })
      fetchMock.mockResolvedValue(streamResponse(['data: [DONE]\n\n']))
      const events = await collect(streamChatCompletion(userMsg, emptyContext))
      expect(events).toEqual([{ type: 'error', error: 'The model returned an empty response.' }])
    })

    it('reports the API error message on non-OK responses', async () => {
      setAISettings({ apiKey: 'k' })
      fetchMock.mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: { message: 'Incorrect API key' } }),
      })
      expect(await collect(streamChatCompletion(userMsg, emptyContext))).toEqual([
        { type: 'error', error: 'Incorrect API key' },
      ])
    })

    it('falls back to status code when the error body is unusable', async () => {
      setAISettings({ apiKey: 'k' })
      fetchMock.mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => {
          throw new Error('html')
        },
      })
      expect(await collect(streamChatCompletion(userMsg, emptyContext))).toEqual([
        { type: 'error', error: 'API error: 500' },
      ])

      fetchMock.mockResolvedValue({ ok: false, status: 429, json: async () => ({}) })
      expect(await collect(streamChatCompletion(userMsg, emptyContext))).toEqual([
        { type: 'error', error: 'API error: 429' },
      ])
    })

    it('errors when the response has no body', async () => {
      setAISettings({ apiKey: 'k' })
      fetchMock.mockResolvedValue({ ok: true, status: 200, body: null })
      expect(await collect(streamChatCompletion(userMsg, emptyContext))).toEqual([
        { type: 'error', error: 'No response body' },
      ])
    })

    it('yields network errors', async () => {
      setAISettings({ apiKey: 'k' })
      fetchMock.mockRejectedValue(new Error('Failed to fetch'))
      expect(await collect(streamChatCompletion(userMsg, emptyContext))).toEqual([
        { type: 'error', error: 'Failed to fetch' },
      ])
      fetchMock.mockRejectedValue('weird')
      expect(await collect(streamChatCompletion(userMsg, emptyContext))).toEqual([
        { type: 'error', error: 'Unknown error' },
      ])
    })
  })

  describe('continueWithToolResults', () => {
    it('delegates to the same streaming logic', async () => {
      setAISettings({ apiKey: 'k' })
      fetchMock.mockResolvedValue(streamResponse([delta({ content: 'after tools' })]))
      const messages: ChatMessage[] = [
        { id: '0', role: 'user', content: 'go', timestamp: 0 },
        {
          id: '1',
          role: 'assistant',
          content: '',
          timestamp: 0,
          toolCalls: [{ id: 'c1', name: 'searchOntology', arguments: {}, status: 'completed' }],
        },
        { id: '2', role: 'tool', content: '{}', timestamp: 0, toolCallId: 'c1' },
      ]
      const events = await collect(continueWithToolResults(messages, emptyContext))
      expect(events).toEqual([{ type: 'content', content: 'after tools' }, { type: 'done' }])
      const body = JSON.parse(fetchMock.mock.calls[0][1].body)
      expect(body.messages[3]).toEqual({ role: 'tool', content: '{}', tool_call_id: 'c1' })
    })
  })

  describe('context compaction in requests', () => {
    const big = (label: string) => JSON.stringify({ type: 'select', data: label.repeat(4000) })

    /** One user turn containing a tool round with a large result */
    function toolTurn(n: number): ChatMessage[] {
      return [
        { id: `u${n}`, role: 'user', content: `question ${n}`, timestamp: n },
        {
          id: `a${n}`,
          role: 'assistant',
          content: '',
          timestamp: n,
          toolCalls: [
            { id: `c${n}`, name: 'runSparqlQuery', arguments: { query: 'q' }, status: 'completed' },
          ],
        },
        { id: `t${n}`, role: 'tool', content: big(`r${n}`), timestamp: n, toolCallId: `c${n}` },
        { id: `f${n}`, role: 'assistant', content: `answer ${n}`, timestamp: n },
      ]
    }

    const chatBody = (call = 0) => JSON.parse(fetchMock.mock.calls[call][1].body)
    const jsonResponse = (body: unknown, ok = true, status = 200) => ({
      ok,
      status,
      json: async () => body,
    })

    it("elides old tool results in the request without touching the caller's messages", async () => {
      setAISettings({ apiKey: 'k', contextTokenBudget: 1000000 })
      fetchMock.mockResolvedValue(streamResponse([delta({ content: 'ok' })]))
      const messages = [...toolTurn(1), ...toolTurn(2), ...toolTurn(3)]
      const original = messages[2].content

      const events = await collect(streamChatCompletion(messages, emptyContext))
      expect(events).toEqual([{ type: 'content', content: 'ok' }, { type: 'done' }])

      const sent = chatBody().messages.filter((m: { role: string }) => m.role === 'tool')
      expect(JSON.parse(sent[0].content)).toEqual({
        type: 'select',
        elided: expect.stringContaining('Older tool result removed'),
      })
      expect(sent[1].content).toBe(messages[6].content)
      expect(sent[2].content).toBe(messages[10].content)
      expect(messages[2].content).toBe(original)
    })

    it('strips unanswered tool calls and orphaned tool results from the request', async () => {
      setAISettings({ apiKey: 'k' })
      fetchMock.mockResolvedValue(streamResponse([delta({ content: 'ok' })]))
      const messages: ChatMessage[] = [
        { id: 'x', role: 'tool', content: '{}', timestamp: 0, toolCallId: 'gone' },
        { id: 'u', role: 'user', content: 'hi', timestamp: 1 },
        {
          id: 'a',
          role: 'assistant',
          content: '',
          timestamp: 2,
          toolCalls: [{ id: 'c', name: 'runSparqlQuery', arguments: {}, status: 'executing' }],
        },
        { id: 'u2', role: 'user', content: 'still there?', timestamp: 3 },
      ]
      await collect(streamChatCompletion(messages, emptyContext))
      expect(chatBody().messages.slice(1)).toEqual([
        { role: 'user', content: 'hi' },
        { role: 'user', content: 'still there?' },
      ])
    })

    it('summarizes the oldest turns with the summary model when over budget', async () => {
      setAISettings({
        apiKey: 'k',
        model: 'chat-model',
        summaryModel: 'small-model',
        contextTokenBudget: 4000,
      })
      fetchMock
        .mockResolvedValueOnce(
          jsonResponse({ choices: [{ message: { content: ' Earlier: found ex:Person. ' } }] })
        )
        .mockResolvedValueOnce(streamResponse([delta({ content: 'ok' })]))
      const messages = [...toolTurn(1), ...toolTurn(2), ...toolTurn(3), ...toolTurn(4)]

      const events = await collect(
        streamChatCompletion(messages, emptyContext, {
          summary: { text: 'Even earlier stuff.', coversThroughMessageId: 'not-in-history' },
        })
      )

      expect(events[0].type).toBe('compaction')
      expect(events[0].compaction).toMatchObject({
        summaryUpdated: true,
        omittedTurns: 0,
        summary: { text: 'Earlier: found ex:Person.' },
      })
      const covered = events[0].compaction!.summary!.coversThroughMessageId
      expect(covered).toMatch(/^f\d$/)

      // Summary request: summary model, no tools, not streamed, carries the old summary + transcript
      const summaryBody = chatBody(0)
      expect(summaryBody.model).toBe('small-model')
      expect(summaryBody.stream).toBe(false)
      expect(summaryBody.tools).toBeUndefined()
      expect(summaryBody.messages[1].content).toContain('Even earlier stuff.')
      expect(summaryBody.messages[1].content).toContain('User: question 1')
      expect(summaryBody.messages[1].content).toContain('Assistant called runSparqlQuery')

      // Chat request: chat model, summary in the system prompt, dropped turns gone
      const body = chatBody(1)
      expect(body.model).toBe('chat-model')
      expect(body.messages[0].content).toContain('## Earlier Conversation')
      expect(body.messages[0].content).toContain('Earlier: found ex:Person.')
      const users = body.messages.filter((m: { role: string }) => m.role === 'user')
      expect(users[0].content).not.toBe('question 1')
      expect(users[users.length - 1].content).toBe('question 4')
    })

    it('summarizes with the chat model when no summary model is set', async () => {
      setAISettings({
        apiKey: 'k',
        model: 'chat-model',
        summaryModel: '  ',
        contextTokenBudget: 4000,
      })
      fetchMock
        .mockResolvedValueOnce(jsonResponse({ choices: [{ message: { content: 'S' } }] }))
        .mockResolvedValueOnce(streamResponse([delta({ content: 'ok' })]))
      await collect(
        streamChatCompletion(
          [...toolTurn(1), ...toolTurn(2), ...toolTurn(3), ...toolTurn(4)],
          emptyContext
        )
      )
      expect(chatBody(0).model).toBe('chat-model')
      expect(chatBody(0).messages[1].content).not.toContain('Existing summary')
    })

    it.each([
      ['an HTTP error', () => jsonResponse({}, false, 500)],
      ['empty content', () => jsonResponse({ choices: [{ message: { content: '  ' } }] })],
      ['a network failure', () => Promise.reject(new Error('down'))],
    ])('omits the oldest turns and still sends when summarizing hits %s', async (_, response) => {
      setAISettings({ apiKey: 'k', contextTokenBudget: 4000 })
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      fetchMock
        .mockImplementationOnce(response)
        .mockResolvedValueOnce(streamResponse([delta({ content: 'ok' })]))

      const events = await collect(
        streamChatCompletion(
          [...toolTurn(1), ...toolTurn(2), ...toolTurn(3), ...toolTurn(4)],
          emptyContext
        )
      )

      expect(events[0]).toMatchObject({
        type: 'compaction',
        compaction: { summaryUpdated: false, summary: null },
      })
      expect(events[0].compaction!.omittedTurns).toBeGreaterThan(0)
      expect(events.slice(1)).toEqual([{ type: 'content', content: 'ok' }, { type: 'done' }])
      expect(chatBody(1).messages[0].content).toMatch(/\d+ earlier turn\(s\) were omitted/)
      expect(warn).toHaveBeenCalled()
    })

    it('sends only what follows an existing summary and does not re-summarize under budget', async () => {
      setAISettings({ apiKey: 'k' })
      fetchMock.mockResolvedValue(streamResponse([delta({ content: 'ok' })]))
      const messages = [...toolTurn(1), ...toolTurn(2)]

      const events = await collect(
        streamChatCompletion(messages, emptyContext, {
          summary: { text: 'Turn one summary.', coversThroughMessageId: 'f1' },
        })
      )

      expect(events).toEqual([{ type: 'content', content: 'ok' }, { type: 'done' }])
      expect(fetchMock).toHaveBeenCalledTimes(1)
      const body = chatBody()
      expect(body.messages[0].content).toContain('Turn one summary.')
      expect(body.messages[1]).toEqual({ role: 'user', content: 'question 2' })
    })

    it('falls back to the default budget when the setting is not a positive number', async () => {
      setAISettings({ apiKey: 'k', contextTokenBudget: null })
      fetchMock.mockResolvedValue(streamResponse([delta({ content: 'ok' })]))
      const events = await collect(streamChatCompletion(toolTurn(1), emptyContext))
      expect(events).toEqual([{ type: 'content', content: 'ok' }, { type: 'done' }])
      expect(chatBody().messages).toHaveLength(5)
    })
  })

  describe('buildSystemPrompt earlier-conversation section', () => {
    it('is absent by default and tells the model old tool results may be elided', () => {
      const p = buildSystemPrompt(emptyContext)
      expect(p).not.toContain('## Earlier Conversation')
      expect(p).toContain('Results of older tool calls may be elided')
    })

    it('includes the summary and the omitted-turn count', () => {
      const p = buildSystemPrompt(emptyContext, undefined, { summary: 'S1', omittedTurns: 3 })
      expect(p).toContain('## Earlier Conversation')
      expect(p).toContain('S1')
      expect(p).toContain('3 earlier turn(s) were omitted')
    })
  })
})
