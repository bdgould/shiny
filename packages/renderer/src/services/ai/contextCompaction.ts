/**
 * Context compaction for the AI chat.
 *
 * The store keeps the full conversation for display; these helpers decide what
 * is actually sent to the model so long chats stay inside its context window.
 * Everything here is pure: inputs are never mutated.
 */

import type { ChatMessage, ConversationSummary } from '../../types/aiChat'

/** Tool results at or below this size are never elided */
const ELIDE_MIN_CHARS = 300
/** String fields longer than this are dropped from an elided result */
const ELIDE_MAX_STRING_CHARS = 200
/** Turns whose tool results are always sent in full */
const KEEP_RECENT_TURNS = 2
/** Rough per-message framing cost, in tokens */
const MESSAGE_OVERHEAD_TOKENS = 4
/** After overflowing, compact down to this share of the budget so it is not redone every turn */
const COMPACTION_TARGET_RATIO = 0.7
/** Never squeeze the conversation itself below this many tokens */
const MIN_CONVERSATION_TOKENS = 1000
/** Per-message and overall caps for the transcript handed to the summarizer */
const TRANSCRIPT_MESSAGE_CHARS = 2000
const TRANSCRIPT_MAX_CHARS = 60000

export const ELIDED_NOTE =
  'Older tool result removed to save context; call the tool again if you need it.'

/**
 * Split a conversation into turns: a user message plus everything up to the
 * next user message. Messages before the first user message form their own turn.
 */
export function groupIntoTurns(messages: ChatMessage[]): ChatMessage[][] {
  const turns: ChatMessage[][] = []
  for (const message of messages) {
    if (message.role === 'user' || turns.length === 0) {
      turns.push([message])
    } else {
      turns[turns.length - 1].push(message)
    }
  }
  return turns
}

/**
 * Cap the conversation at `maxMessages` by dropping whole turns from the oldest
 * end, so a tool call is never separated from its result. The newest turn is
 * always kept, even if it alone exceeds the cap.
 */
export function trimToTurns(messages: ChatMessage[], maxMessages: number): ChatMessage[] {
  if (messages.length <= maxMessages) return messages
  const turns = groupIntoTurns(messages)
  let count = messages.length
  let start = 0
  while (count > maxMessages && start < turns.length - 1) {
    count -= turns[start].length
    start++
  }
  return turns.slice(start).flat()
}

/** Remove tool messages whose tool call does not appear earlier in the conversation */
export function dropOrphanToolMessages(messages: ChatMessage[]): ChatMessage[] {
  const known = new Set<string>()
  return messages.filter((message) => {
    if (message.role === 'assistant') {
      for (const toolCall of message.toolCalls ?? []) known.add(toolCall.id)
    }
    return message.role !== 'tool' || (!!message.toolCallId && known.has(message.toolCallId))
  })
}

/** Strip tool calls that have no result message; APIs reject unanswered calls */
export function dropUnansweredToolCalls(messages: ChatMessage[]): ChatMessage[] {
  const answered = new Set<string>()
  for (const message of messages) {
    if (message.role === 'tool' && message.toolCallId) answered.add(message.toolCallId)
  }
  return messages.map((message) => {
    if (message.role !== 'assistant' || !message.toolCalls?.length) return message
    const kept = message.toolCalls.filter((toolCall) => answered.has(toolCall.id))
    return kept.length === message.toolCalls.length ? message : { ...message, toolCalls: kept }
  })
}

/** Make a conversation structurally valid for a chat-completions request */
export function sanitizeForRequest(messages: ChatMessage[]): ChatMessage[] {
  return dropUnansweredToolCalls(dropOrphanToolMessages(messages))
}

/**
 * Replace a large tool result with a small stub that keeps its scalar facts
 * (type, counts, flags, short strings) and drops the bulk.
 */
export function elideToolResult(content: string): string {
  if (content.length <= ELIDE_MIN_CHARS) return content

  const stub: Record<string, unknown> = {}
  try {
    const parsed: unknown = JSON.parse(content)
    if (Array.isArray(parsed)) {
      stub.itemCount = parsed.length
    } else if (parsed && typeof parsed === 'object') {
      for (const [key, value] of Object.entries(parsed)) {
        if (Array.isArray(value)) {
          stub[`${key}Count`] = value.length
        } else if (value === null || typeof value === 'number' || typeof value === 'boolean') {
          stub[key] = value
        } else if (typeof value === 'string' && value.length <= ELIDE_MAX_STRING_CHARS) {
          stub[key] = value
        }
      }
    }
  } catch {
    stub.originalChars = content.length
  }
  stub.elided = ELIDED_NOTE
  return JSON.stringify(stub)
}

/** Elide the tool results that come before `index` */
export function elideToolResultsBefore(messages: ChatMessage[], index: number): ChatMessage[] {
  return messages.map((message, i) => {
    if (i >= index || message.role !== 'tool') return message
    const content = elideToolResult(message.content)
    return content === message.content ? message : { ...message, content }
  })
}

/** Elide tool results from all but the most recent turns */
export function elideOldToolResults(
  messages: ChatMessage[],
  keepRecentTurns = KEEP_RECENT_TURNS
): ChatMessage[] {
  const turns = groupIntoTurns(messages)
  const oldTurns = turns.slice(0, Math.max(0, turns.length - keepRecentTurns))
  const boundary = oldTurns.reduce((count, turn) => count + turn.length, 0)
  return elideToolResultsBefore(messages, boundary)
}

/** Rough token estimate for a piece of text (about four characters per token) */
export function estimateTextTokens(text: string): number {
  return Math.ceil(text.length / 4)
}

/** Rough token estimate for a list of messages, including tool-call arguments */
export function estimateTokens(messages: ChatMessage[]): number {
  let chars = 0
  for (const message of messages) {
    chars += message.content.length
    for (const toolCall of message.toolCalls ?? []) {
      chars += toolCall.name.length + JSON.stringify(toolCall.arguments).length
    }
  }
  return Math.ceil(chars / 4) + messages.length * MESSAGE_OVERHEAD_TOKENS
}

export interface BudgetFit {
  /** Messages to send */
  messages: ChatMessage[]
  /** Messages removed, oldest first */
  dropped: ChatMessage[]
  /** How many whole turns were removed */
  droppedTurns: number
  /** Estimated tokens of `messages` */
  estimatedTokens: number
}

/**
 * Fit the conversation into `budget` tokens by dropping the oldest whole turns.
 * Once over budget it drops down to `target`, leaving headroom so the next few
 * turns do not each trigger another compaction. The newest turn always survives;
 * if it alone is over budget, the results of its earlier tool rounds are elided.
 */
export function fitToBudget(
  messages: ChatMessage[],
  budget: number,
  target = Math.floor(budget * COMPACTION_TARGET_RATIO)
): BudgetFit {
  let estimatedTokens = estimateTokens(messages)
  if (estimatedTokens <= budget) {
    return { messages, dropped: [], droppedTurns: 0, estimatedTokens }
  }

  const turns = groupIntoTurns(messages)
  let start = 0
  while (estimatedTokens > target && start < turns.length - 1) {
    estimatedTokens -= estimateTokens(turns[start])
    start++
  }

  let kept = turns.slice(start).flat()
  if (estimatedTokens > budget) {
    let lastToolRound = -1
    kept.forEach((message, i) => {
      if (message.role === 'assistant' && message.toolCalls?.length) lastToolRound = i
    })
    if (lastToolRound > 0) {
      kept = elideToolResultsBefore(kept, lastToolRound)
      estimatedTokens = estimateTokens(kept)
    }
  }

  return {
    messages: kept,
    dropped: turns.slice(0, start).flat(),
    droppedTurns: start,
    estimatedTokens,
  }
}

/** Render messages as a plain-text transcript for the summarizer */
export function renderTranscript(messages: ChatMessage[]): string {
  const clip = (text: string) =>
    text.length > TRANSCRIPT_MESSAGE_CHARS ? `${text.slice(0, TRANSCRIPT_MESSAGE_CHARS)}…` : text

  const lines: string[] = []
  for (const message of messages) {
    if (message.role === 'user') {
      lines.push(`User: ${clip(message.content)}`)
    } else if (message.role === 'tool') {
      lines.push(`Tool result: ${clip(message.content)}`)
    } else {
      if (message.content) lines.push(`Assistant: ${clip(message.content)}`)
      for (const toolCall of message.toolCalls ?? []) {
        lines.push(`Assistant called ${toolCall.name}: ${clip(JSON.stringify(toolCall.arguments))}`)
      }
    }
  }

  const transcript = lines.join('\n')
  // Keep the most recent part if the transcript itself is enormous.
  return transcript.length > TRANSCRIPT_MAX_CHARS
    ? `…${transcript.slice(-TRANSCRIPT_MAX_CHARS)}`
    : transcript
}

export interface CompactionOptions {
  /** Total token budget for the request */
  budget: number
  /** Tokens already spoken for (system prompt, tool definitions) */
  overheadTokens?: number
  /** Summary of turns compacted by earlier requests */
  summary?: ConversationSummary | null
  /** Produces a summary of the dropped turns; when absent or failing, turns are just omitted */
  summarize?: (dropped: ChatMessage[], previousSummary: string | null) => Promise<string>
}

export interface CompactionResult {
  /** Messages to send */
  messages: ChatMessage[]
  /** Summary to include in the prompt, if any */
  summary: ConversationSummary | null
  /** Whether `summary` was (re)generated by this call */
  summaryUpdated: boolean
  /** Turns left out of this request with no summary covering them */
  omittedTurns: number
}

/**
 * Prepare a conversation for a request: skip what an existing summary covers,
 * repair structure, elide old tool results, then enforce the token budget,
 * summarizing whatever has to be dropped.
 */
export async function compactForRequest(
  messages: ChatMessage[],
  options: CompactionOptions
): Promise<CompactionResult> {
  let summary = options.summary ?? null
  let working = messages

  if (summary) {
    const coveredThrough = working.findIndex((m) => m.id === summary!.coversThroughMessageId)
    // Not found means the covered messages were already trimmed from the store.
    if (coveredThrough !== -1) working = working.slice(coveredThrough + 1)
  }

  working = elideOldToolResults(sanitizeForRequest(working))

  const reserved = (options.overheadTokens ?? 0) + (summary ? estimateTextTokens(summary.text) : 0)
  const available = Math.max(MIN_CONVERSATION_TOKENS, options.budget - reserved)
  const fit = fitToBudget(working, available)

  let summaryUpdated = false
  let omittedTurns = 0

  if (fit.droppedTurns > 0) {
    let text = ''
    if (options.summarize) {
      try {
        text = (await options.summarize(fit.dropped, summary?.text ?? null)).trim()
      } catch (error) {
        console.warn('Failed to summarize earlier conversation:', error)
      }
    }

    if (text) {
      summary = { text, coversThroughMessageId: fit.dropped[fit.dropped.length - 1].id }
      summaryUpdated = true
    } else {
      omittedTurns = fit.droppedTurns
    }
  }

  return { messages: fit.messages, summary, summaryUpdated, omittedTurns }
}
