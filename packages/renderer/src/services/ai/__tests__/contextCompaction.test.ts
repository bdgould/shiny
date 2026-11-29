import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  ELIDED_NOTE,
  compactForRequest,
  dropOrphanToolMessages,
  dropUnansweredToolCalls,
  elideOldToolResults,
  elideToolResult,
  elideToolResultsBefore,
  estimateTextTokens,
  estimateTokens,
  fitToBudget,
  groupIntoTurns,
  renderTranscript,
  sanitizeForRequest,
  trimToTurns,
} from '../contextCompaction'
import type { ChatMessage } from '../../../types/aiChat'

const user = (id: string, content = `user ${id}`): ChatMessage => ({
  id,
  role: 'user',
  content,
  timestamp: 0,
})

const assistant = (
  id: string,
  content = `assistant ${id}`,
  callIds: string[] = []
): ChatMessage => ({
  id,
  role: 'assistant',
  content,
  timestamp: 0,
  ...(callIds.length
    ? {
        toolCalls: callIds.map((callId) => ({
          id: callId,
          name: 'runSparqlQuery',
          arguments: { query: 'SELECT * WHERE { ?s ?p ?o }' },
          status: 'completed' as const,
        })),
      }
    : {}),
})

const toolResult = (id: string, callId: string, content = '{"ok":true}'): ChatMessage => ({
  id,
  role: 'tool',
  content,
  timestamp: 0,
  toolCallId: callId,
})

const bigResult = (chars = 4000) =>
  JSON.stringify({ type: 'select', rowCount: 20, truncated: true, rows: ['x'.repeat(chars)] })

/** A user turn with one tool round: user, assistant(call), tool, assistant */
function toolTurn(n: number, result = bigResult()): ChatMessage[] {
  return [
    user(`u${n}`),
    assistant(`a${n}`, '', [`c${n}`]),
    toolResult(`t${n}`, `c${n}`, result),
    assistant(`f${n}`),
  ]
}

/** Every tool message follows its call and every call is answered */
function expectValidSequence(messages: ChatMessage[]) {
  const seen = new Set<string>()
  const answered = new Set(messages.filter((m) => m.role === 'tool').map((m) => m.toolCallId))
  for (const message of messages) {
    for (const call of message.toolCalls ?? []) {
      seen.add(call.id)
      expect(answered.has(call.id)).toBe(true)
    }
    if (message.role === 'tool') expect(seen.has(message.toolCallId!)).toBe(true)
  }
}

const ids = (messages: ChatMessage[]) => messages.map((m) => m.id)

afterEach(() => {
  vi.restoreAllMocks()
})

describe('groupIntoTurns', () => {
  it('returns no turns for an empty conversation', () => {
    expect(groupIntoTurns([])).toEqual([])
  })

  it('starts a turn at each user message and keeps tool rounds inside it', () => {
    const messages = [...toolTurn(1), user('u2'), user('u3'), assistant('a3')]
    expect(groupIntoTurns(messages).map(ids)).toEqual([
      ['u1', 'a1', 't1', 'f1'],
      ['u2'],
      ['u3', 'a3'],
    ])
  })

  it('puts messages before the first user message in their own turn', () => {
    const messages = [assistant('a0'), toolResult('t0', 'c0'), user('u1')]
    expect(groupIntoTurns(messages).map(ids)).toEqual([['a0', 't0'], ['u1']])
  })
})

describe('trimToTurns', () => {
  it('returns the same array when within the cap', () => {
    const messages = toolTurn(1)
    expect(trimToTurns(messages, 4)).toBe(messages)
  })

  it('drops whole turns from the oldest end, never starting mid-turn', () => {
    const messages = [...toolTurn(1), ...toolTurn(2), ...toolTurn(3)]
    // A plain slice(-6) would start at the tool result of turn 2.
    const trimmed = trimToTurns(messages, 6)
    expect(ids(trimmed)).toEqual(['u3', 'a3', 't3', 'f3'])
    expectValidSequence(trimmed)
  })

  it('keeps the newest turn even when it alone exceeds the cap', () => {
    const messages = [user('u0'), ...toolTurn(1)]
    expect(ids(trimToTurns(messages, 2))).toEqual(['u1', 'a1', 't1', 'f1'])
  })
})

describe('structure repair', () => {
  it('drops tool messages with no earlier call, including ones that precede their call', () => {
    const messages = [
      toolResult('orphan', 'gone'),
      toolResult('early', 'c1'),
      { ...toolResult('noid', 'x'), toolCallId: undefined },
      ...toolTurn(1),
    ]
    expect(ids(dropOrphanToolMessages(messages))).toEqual(['u1', 'a1', 't1', 'f1'])
  })

  it('strips unanswered tool calls but leaves answered ones and other messages alone', () => {
    const answered = assistant('a1', '', ['c1'])
    const mixed = assistant('a2', 'text', ['c2', 'c3'])
    const messages = [user('u1'), answered, toolResult('t1', 'c1'), mixed, toolResult('t2', 'c2')]
    const result = dropUnansweredToolCalls(messages)
    expect(result[1]).toBe(answered)
    expect(result[3].toolCalls!.map((c) => c.id)).toEqual(['c2'])
    expect(mixed.toolCalls).toHaveLength(2)
  })

  it('sanitizeForRequest yields a valid sequence', () => {
    const messages = [
      toolResult('orphan', 'gone'),
      user('u1'),
      assistant('a1', '', ['pending']),
      ...toolTurn(2),
    ]
    const result = sanitizeForRequest(messages)
    expectValidSequence(result)
    expect(result.find((m) => m.id === 'a1')!.toolCalls).toEqual([])
  })
})

describe('elideToolResult', () => {
  it('passes small results through unchanged', () => {
    expect(elideToolResult('{"ok":true}')).toBe('{"ok":true}')
    expect(elideToolResult('plain text')).toBe('plain text')
  })

  it('keeps scalars and array counts and drops the bulk of a SELECT result', () => {
    expect(JSON.parse(elideToolResult(bigResult()))).toEqual({
      type: 'select',
      rowCount: 20,
      truncated: true,
      rowsCount: 1,
      elided: ELIDED_NOTE,
    })
  })

  it('drops long strings and nested objects but keeps short strings and nulls', () => {
    const content = JSON.stringify({
      type: 'construct',
      tripleCount: 50,
      format: 'turtle',
      data: 't'.repeat(5000),
      meta: { nested: true },
      note: null,
    })
    expect(JSON.parse(elideToolResult(content))).toEqual({
      type: 'construct',
      tripleCount: 50,
      format: 'turtle',
      note: null,
      elided: ELIDED_NOTE,
    })
  })

  it('keeps short error messages', () => {
    const content = JSON.stringify({ error: 'Query timed out', detail: 'd'.repeat(1000) })
    expect(JSON.parse(elideToolResult(content))).toEqual({
      error: 'Query timed out',
      elided: ELIDED_NOTE,
    })
  })

  it('summarizes top-level arrays, bare strings and non-JSON by size', () => {
    const array = JSON.stringify(Array.from({ length: 200 }, (_, i) => `item-${i}`))
    expect(JSON.parse(elideToolResult(array))).toEqual({ itemCount: 200, elided: ELIDED_NOTE })

    expect(JSON.parse(elideToolResult(JSON.stringify('s'.repeat(500))))).toEqual({
      elided: ELIDED_NOTE,
    })

    const text = 'not json '.repeat(100)
    expect(JSON.parse(elideToolResult(text))).toEqual({
      originalChars: text.length,
      elided: ELIDED_NOTE,
    })
  })
})

describe('elideOldToolResults', () => {
  it('elides results in old turns and leaves the two most recent turns intact', () => {
    const messages = [...toolTurn(1), ...toolTurn(2), ...toolTurn(3)]
    const result = elideOldToolResults(messages)
    expect(JSON.parse(result[2].content).elided).toBe(ELIDED_NOTE)
    expect(result[6]).toBe(messages[6])
    expect(result[10]).toBe(messages[10])
    expect(result[2].toolCallId).toBe('c1')
    expectValidSequence(result)
  })

  it('does not mutate its input and reuses untouched messages', () => {
    const messages = [...toolTurn(1, '{"ok":true}'), ...toolTurn(2), ...toolTurn(3), ...toolTurn(4)]
    const before = JSON.stringify(messages)
    const result = elideOldToolResults(messages)
    expect(JSON.stringify(messages)).toBe(before)
    expect(result[2]).toBe(messages[2]) // small result: same object
    expect(result[6]).not.toBe(messages[6])
  })

  it('honours keepRecentTurns, including more turns than exist', () => {
    const messages = [...toolTurn(1), ...toolTurn(2)]
    expect(elideOldToolResults(messages, 5)).toEqual(messages)
    expect(JSON.parse(elideOldToolResults(messages, 0)[6].content).elided).toBe(ELIDED_NOTE)
  })

  it('elideToolResultsBefore only touches tool messages before the index', () => {
    const messages = [...toolTurn(1), ...toolTurn(2)]
    const result = elideToolResultsBefore(messages, 6)
    expect(result[2].content).not.toBe(messages[2].content)
    expect(result[6]).toBe(messages[6])
    expect(result[0]).toBe(messages[0])
  })
})

describe('token estimates', () => {
  it('estimates text at about four characters per token', () => {
    expect(estimateTextTokens('')).toBe(0)
    expect(estimateTextTokens('abcde')).toBe(2)
  })

  it('scales with content and counts tool-call names and arguments', () => {
    expect(estimateTokens([])).toBe(0)
    const plain = estimateTokens([user('u', 'x'.repeat(400))])
    expect(plain).toBe(104)
    const withCall = estimateTokens([assistant('a', 'x'.repeat(400), ['c1'])])
    expect(withCall).toBeGreaterThan(plain)
  })
})

describe('fitToBudget', () => {
  it('is a no-op under budget', () => {
    const messages = [...toolTurn(1), ...toolTurn(2)]
    const fit = fitToBudget(messages, 100000)
    expect(fit.messages).toBe(messages)
    expect(fit).toMatchObject({ dropped: [], droppedTurns: 0 })
    expect(fit.estimatedTokens).toBe(estimateTokens(messages))
  })

  it('drops the oldest whole turns down to the target and reports them', () => {
    const messages = [...toolTurn(1), ...toolTurn(2), ...toolTurn(3), ...toolTurn(4)]
    const perTurn = estimateTokens(toolTurn(1))
    // Budget fits 3 turns but not 4; the 70% target then leaves room for only 2.
    const fit = fitToBudget(messages, Math.floor(perTurn * 3.5))
    expect(fit.droppedTurns).toBe(2)
    expect(ids(fit.dropped)).toEqual(['u1', 'a1', 't1', 'f1', 'u2', 'a2', 't2', 'f2'])
    expect(ids(fit.messages)).toEqual(['u3', 'a3', 't3', 'f3', 'u4', 'a4', 't4', 'f4'])
    expect(fit.estimatedTokens).toBe(estimateTokens(fit.messages))
    expectValidSequence(fit.messages)
  })

  it('honours an explicit target', () => {
    const messages = [...toolTurn(1), ...toolTurn(2), ...toolTurn(3), ...toolTurn(4)]
    const perTurn = estimateTokens(toolTurn(1))
    const budget = Math.floor(perTurn * 3.5)
    expect(fitToBudget(messages, budget, budget).droppedTurns).toBe(1)
  })

  it('always keeps the newest turn', () => {
    const messages = [...toolTurn(1), ...toolTurn(2)]
    const fit = fitToBudget(messages, 10)
    expect(fit.droppedTurns).toBe(1)
    expect(ids(fit.messages)).toEqual(['u2', 'a2', 't2', 'f2'])
  })

  it('elides earlier tool rounds when the newest turn alone is over budget', () => {
    const turn = [
      user('u1'),
      assistant('a1', '', ['c1']),
      toolResult('t1', 'c1', bigResult()),
      assistant('a2', '', ['c2']),
      toolResult('t2', 'c2', bigResult()),
    ]
    const fit = fitToBudget(turn, 1500)
    expect(fit.droppedTurns).toBe(0)
    expect(JSON.parse(fit.messages[2].content).elided).toBe(ELIDED_NOTE)
    expect(fit.messages[4]).toBe(turn[4]) // latest round stays whole
    expect(fit.estimatedTokens).toBeLessThan(estimateTokens(turn))
    expectValidSequence(fit.messages)
  })

  it('sends an oversized single-round turn as-is', () => {
    const turn = toolTurn(1).slice(0, 3)
    const fit = fitToBudget(turn, 10)
    expect(fit.messages).toEqual(turn)
    expect(fit.droppedTurns).toBe(0)
  })
})

describe('renderTranscript', () => {
  it('labels each kind of message and skips empty assistant text', () => {
    const transcript = renderTranscript(toolTurn(1, '{"rows":2}'))
    expect(transcript.split('\n')).toEqual([
      'User: user u1',
      'Assistant called runSparqlQuery: {"query":"SELECT * WHERE { ?s ?p ?o }"}',
      'Tool result: {"rows":2}',
      'Assistant: assistant f1',
    ])
  })

  it('clips long messages and keeps the tail of an enormous transcript', () => {
    const clipped = renderTranscript([user('u', 'x'.repeat(5000))])
    expect(clipped.length).toBeLessThan(2100)
    expect(clipped.endsWith('…')).toBe(true)

    const many = Array.from({ length: 60 }, (_, i) => user(`u${i}`, `${i}:`.padEnd(1900, 'y')))
    const transcript = renderTranscript(many)
    expect(transcript.length).toBe(60001)
    expect(transcript.startsWith('…')).toBe(true)
    expect(transcript).toContain('59:')
    expect(transcript).not.toContain('User: 0:')
  })
})

describe('compactForRequest', () => {
  const longChat = () => [...toolTurn(1), ...toolTurn(2), ...toolTurn(3), ...toolTurn(4)]
  // Fits the two recent (un-elided) turns' worth only after compaction.
  const tightBudget = 1500

  it('only sanitizes and elides when under budget', async () => {
    const summarize = vi.fn()
    const messages = [toolResult('orphan', 'gone'), ...longChat()]
    const result = await compactForRequest(messages, { budget: 1000000, summarize })
    expect(summarize).not.toHaveBeenCalled()
    expect(result).toMatchObject({ summary: null, summaryUpdated: false, omittedTurns: 0 })
    expect(ids(result.messages)).toEqual(ids(longChat()))
    expect(JSON.parse(result.messages[2].content).elided).toBe(ELIDED_NOTE)
  })

  it('summarizes dropped turns and records what the summary covers', async () => {
    const summarize = vi.fn().mockResolvedValue('  the summary  ')
    const result = await compactForRequest(longChat(), { budget: tightBudget, summarize })

    expect(summarize).toHaveBeenCalledTimes(1)
    const [dropped, previous] = summarize.mock.calls[0]
    expect(previous).toBeNull()
    expect(dropped[0].id).toBe('u1')
    expect(result.summaryUpdated).toBe(true)
    expect(result.omittedTurns).toBe(0)
    expect(result.summary).toEqual({
      text: 'the summary',
      coversThroughMessageId: dropped[dropped.length - 1].id,
    })
    expect(ids(result.messages)).not.toContain('u1')
    expect(result.messages[result.messages.length - 1].id).toBe('f4')
    expectValidSequence(result.messages)
  })

  it('skips what an existing summary covers and reuses it when nothing new overflows', async () => {
    const summarize = vi.fn()
    const summary = { text: 'old', coversThroughMessageId: 'f2' }
    const result = await compactForRequest(longChat(), { budget: 1000000, summary, summarize })
    expect(summarize).not.toHaveBeenCalled()
    expect(result.summary).toBe(summary)
    expect(result.summaryUpdated).toBe(false)
    expect(ids(result.messages)).toEqual(['u3', 'a3', 't3', 'f3', 'u4', 'a4', 't4', 'f4'])
  })

  it('folds the previous summary into a new one on a second overflow', async () => {
    const summarize = vi.fn().mockResolvedValue('newer')
    const summary = { text: 'old', coversThroughMessageId: 'f1' }
    const result = await compactForRequest(longChat(), { budget: tightBudget, summary, summarize })
    const [dropped, previous] = summarize.mock.calls[0]
    expect(previous).toBe('old')
    expect(dropped[0].id).toBe('u2')
    expect(result.summary!.text).toBe('newer')
  })

  it('keeps all messages when the summary points at a message no longer in the history', async () => {
    const summary = { text: 'old', coversThroughMessageId: 'trimmed-away' }
    const result = await compactForRequest(toolTurn(1), { budget: 1000000, summary })
    expect(ids(result.messages)).toEqual(['u1', 'a1', 't1', 'f1'])
    expect(result.summary).toBe(summary)
  })

  it.each([
    ['throws', () => Promise.reject(new Error('boom'))],
    ['returns blank text', () => Promise.resolve('   ')],
  ])('omits the turns and keeps the old summary when the summarizer %s', async (_, impl) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const summary = { text: 'old', coversThroughMessageId: 'f1' }
    const result = await compactForRequest(longChat(), {
      budget: tightBudget,
      summary,
      summarize: vi.fn().mockImplementation(impl),
    })
    expect(result.summary).toBe(summary)
    expect(result.summaryUpdated).toBe(false)
    expect(result.omittedTurns).toBeGreaterThan(0)
    expect(result.messages[result.messages.length - 1].id).toBe('f4')
  })

  it('omits turns when no summarizer is provided', async () => {
    const result = await compactForRequest(longChat(), { budget: tightBudget })
    expect(result.summary).toBeNull()
    expect(result.omittedTurns).toBeGreaterThan(0)
  })

  it('reserves room for overhead and the existing summary', async () => {
    const messages = [...toolTurn(1, '{}'), ...toolTurn(2, '{}'), ...toolTurn(3, '{}')]
    const size = estimateTokens(messages)
    const budget = 1000 + size

    const roomy = await compactForRequest(messages, { budget, overheadTokens: 0 })
    expect(roomy.omittedTurns).toBe(0)

    // The conversation is never squeezed below the 1000-token floor...
    const floored = await compactForRequest(messages, { budget, overheadTokens: budget })
    expect(floored.omittedTurns).toBe(0)

    // ...but above the floor, overhead does eat into what the conversation gets.
    const padded = [...toolTurn(1), ...toolTurn(2), ...toolTurn(3)].map((m) =>
      m.role === 'assistant' ? { ...m, content: 'z'.repeat(4000) } : m
    )
    const paddedSize = estimateTokens(elideOldToolResults(padded))
    const fits = await compactForRequest(padded, { budget: paddedSize + 10 })
    expect(fits.omittedTurns).toBe(0)
    const squeezed = await compactForRequest(padded, {
      budget: paddedSize + 10,
      overheadTokens: 500,
    })
    expect(squeezed.omittedTurns).toBeGreaterThan(0)
  })
})
