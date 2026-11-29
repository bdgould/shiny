/**
 * AI Chat Service
 * Handles communication with OpenAI-compatible APIs
 */

import type {
  ChatMessage,
  ToolCall,
  ConversationContext,
  ConversationSummary,
  OpenAIMessage,
  OpenAIStreamChunk,
} from '../../types/aiChat'
import {
  getAISettings,
  normalizeBaseUrl,
  getQueryContextSettings,
} from '../preferences/appSettings'
import { aiTools, requiresApproval } from './aiTools'
import {
  compactForRequest,
  estimateTextTokens,
  renderTranscript,
  type CompactionResult,
} from './contextCompaction'

const DEFAULT_CONTEXT_TOKEN_BUDGET = 24000
const SUMMARY_MAX_TOKENS = 500

/** What earlier requests' compaction left out of the message list */
export interface EarlierConversation {
  /** Summary of compacted turns */
  summary?: string | null
  /** Turns omitted with no summary covering them */
  omittedTurns?: number
}

export type ChatStreamEvent = {
  type: 'content' | 'tool_calls' | 'compaction' | 'error' | 'done'
  content?: string
  toolCalls?: ToolCall[]
  compaction?: CompactionResult
  error?: string
}

export interface ChatStreamOptions {
  /** Summary of turns compacted by earlier requests */
  summary?: ConversationSummary | null
}

/**
 * Build the system prompt with context
 */
export function buildSystemPrompt(
  context: ConversationContext,
  maxTokens?: number,
  earlier?: EarlierConversation
): string {
  const queryContextSettings = getQueryContextSettings()

  const parts: string[] = [
    'You are a helpful SPARQL query assistant. You help users write, understand, optimize, and debug SPARQL queries.',
    '',
    'You have access to tools that let you:',
    '- Search the ontology for classes, properties, and individuals',
    '- Get details about specific ontology elements',
    '- Execute SPARQL queries (requires user approval)',
    '- Read the query open in the editor (getCurrentQuery) and page through the results the user is looking at (getQueryResults)',
    "- Read Shiny's own settings and configured backends (getAppSettings, read-only)",
  ]

  // Add query context tool info if enabled
  if (queryContextSettings.enabled) {
    parts.push(
      '- Retrieve project-specific query context and best practices (use getQueryContext tool)'
    )
  }

  parts.push(
    '',
    'When helping with queries:',
    '- Explain concepts clearly',
    '- Suggest improvements and best practices',
    '- Point out potential issues or errors',
    '- Use the ontology search tools to find relevant classes and properties',
    '- When the user asks about their results, read them with getQueryResults instead of re-running the query; fetch more pages only if the first does not answer the question',
    '- Results of older tool calls may be elided from the history to save context; call the tool again if you need the data'
  )

  // Add guidance to use query context tool
  if (queryContextSettings.enabled) {
    parts.push(
      '- Use the getQueryContext tool to check for project-specific conventions before writing queries'
    )
  }

  parts.push(
    '',
    'IMPORTANT: The runSparqlQuery tool requires user approval before execution. The user will see the query and can approve or reject it.',
    '',
    'RESPONSE FORMATTING:',
    '- Use Markdown formatting to structure responses clearly',
    '- Use headers (## or ###) to organize sections in detailed explanations',
    '- Use bullet points or numbered lists for steps/options',
    '- Use code blocks with `sparql` language tag for SPARQL queries',
    '- Use inline code (`backticks`) for property/class names',
    '- Use **bold** for emphasis, blockquotes (>) for notes/warnings'
  )

  // Add response length guidance
  if (maxTokens) {
    parts.push('')
    parts.push('RESPONSE LENGTH:')
    parts.push(
      `- Your response is limited to approximately ${maxTokens} tokens (~${Math.round(maxTokens * 0.75)} words)`
    )
    parts.push('- Be concise and prioritize the most important information')
    parts.push('- For complex topics, focus on the key points and offer to elaborate if needed')
  }

  // Add current query context
  if (context.currentQuery) {
    parts.push('')
    parts.push('## Current Query in Editor')
    parts.push('```sparql')
    parts.push(context.currentQuery)
    parts.push('```')
  }

  // Add backend context
  if (context.backend) {
    parts.push('')
    parts.push('## Connected Backend')
    parts.push(`- Name: ${context.backend.name}`)
    parts.push(`- Type: ${context.backend.type}`)
    parts.push(`- Endpoint: ${context.backend.endpoint}`)
  }

  // Add ontology context
  if (context.ontology) {
    parts.push('')
    parts.push('## Ontology Cache')
    parts.push(`- Classes: ${context.ontology.classCount}`)
    parts.push(`- Properties: ${context.ontology.propertyCount}`)
    parts.push(`- Individuals: ${context.ontology.individualCount}`)
    if (context.ontology.namespaces.length > 0) {
      parts.push(`- Available prefixes: ${context.ontology.namespaces.join(', ')}`)
    }
  }

  // Add what compaction removed from the message list
  if (earlier?.summary || earlier?.omittedTurns) {
    parts.push('')
    parts.push('## Earlier Conversation')
    if (earlier.summary) {
      parts.push(
        'Older turns of this conversation were compacted to fit the context window. Summary of them:'
      )
      parts.push(earlier.summary)
    }
    if (earlier.omittedTurns) {
      parts.push(
        `${earlier.omittedTurns} earlier turn(s) were omitted to fit the context window and are not summarized here. If you need something from them, ask the user.`
      )
    }
  }

  return parts.join('\n')
}

/**
 * Summarize turns that are being compacted out of the conversation.
 * Uses the configured summary model, falling back to the chat model.
 */
export async function summarizeConversation(
  dropped: ChatMessage[],
  previousSummary: string | null
): Promise<string> {
  const settings = getAISettings()
  const baseUrl = normalizeBaseUrl(settings.endpoint)

  const sections: string[] = []
  if (previousSummary) {
    sections.push(`Existing summary of even earlier turns:\n${previousSummary}`)
  }
  sections.push(`Transcript to summarize:\n${renderTranscript(dropped)}`)

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.apiKey}`,
    },
    body: JSON.stringify({
      model: settings.summaryModel?.trim() || settings.model,
      messages: [
        {
          role: 'system',
          content: [
            'You compact the older part of a conversation between a user and a SPARQL query assistant.',
            'Write one summary that replaces the transcript (and the existing summary, if given). Keep:',
            '- what the user is trying to do',
            '- ontology facts discovered: exact IRIs, prefixes, class and property names',
            '- queries that worked or failed, and why',
            '- decisions made and open questions',
            'Be factual and specific. Use at most 300 words. Output only the summary.',
          ].join('\n'),
        },
        { role: 'user', content: sections.join('\n\n') },
      ],
      stream: false,
      temperature: 0.2,
      max_tokens: SUMMARY_MAX_TOKENS,
    }),
  })

  if (!response.ok) {
    throw new Error(`Summary request failed: ${response.status}`)
  }

  const body = await response.json()
  const text = body?.choices?.[0]?.message?.content
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('Summary request returned no content')
  }
  return text.trim()
}

/**
 * Convert internal messages to OpenAI format
 */
export function messagesToOpenAI(messages: ChatMessage[]): OpenAIMessage[] {
  const result: OpenAIMessage[] = []

  for (const msg of messages) {
    if (msg.role === 'user') {
      result.push({
        role: 'user',
        content: msg.content,
      })
    } else if (msg.role === 'assistant') {
      // A turn that produced neither text nor tool calls (e.g. a failed request) carries
      // nothing; sending it as `content: null` makes stricter servers reject every later request.
      if (!msg.content && !msg.toolCalls?.length) continue

      const openaiMsg: OpenAIMessage = {
        role: 'assistant',
        content: msg.content || null,
      }

      // Add tool calls if present
      if (msg.toolCalls && msg.toolCalls.length > 0) {
        openaiMsg.tool_calls = msg.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function' as const,
          function: {
            name: tc.name,
            arguments: JSON.stringify(tc.arguments),
          },
        }))
      }

      result.push(openaiMsg)
    } else if (msg.role === 'tool') {
      result.push({
        role: 'tool',
        content: msg.content,
        tool_call_id: msg.toolCallId,
      })
    }
  }

  return result
}

/**
 * Parse tool calls from OpenAI streaming chunks
 */
interface PartialToolCall {
  id: string
  name: string
  arguments: string
}

/**
 * Stream chat completion from OpenAI-compatible API
 */
export async function* streamChatCompletion(
  messages: ChatMessage[],
  context: ConversationContext,
  options: ChatStreamOptions = {}
): AsyncGenerator<ChatStreamEvent> {
  const settings = getAISettings()

  if (!settings.apiKey) {
    yield { type: 'error', error: 'API key not configured' }
    return
  }

  const baseUrl = normalizeBaseUrl(settings.endpoint)
  const url = `${baseUrl}/chat/completions`

  const maxTokens = settings.maxTokens ?? 2000

  // Keep the request inside the context budget: elide old tool results, then
  // summarize (or, failing that, omit) the oldest turns.
  const budget =
    typeof settings.contextTokenBudget === 'number' && settings.contextTokenBudget > 0
      ? settings.contextTokenBudget
      : DEFAULT_CONTEXT_TOKEN_BUDGET
  const overheadTokens =
    estimateTextTokens(buildSystemPrompt(context, maxTokens)) +
    estimateTextTokens(JSON.stringify(aiTools))
  const compaction = await compactForRequest(messages, {
    budget,
    overheadTokens,
    summary: options.summary,
    summarize: summarizeConversation,
  })
  if (compaction.summaryUpdated || compaction.omittedTurns > 0) {
    yield { type: 'compaction', compaction }
  }

  const systemPrompt = buildSystemPrompt(context, maxTokens, {
    summary: compaction.summary?.text,
    omittedTurns: compaction.omittedTurns,
  })
  const openaiMessages = messagesToOpenAI(compaction.messages)

  const requestBody = {
    model: settings.model,
    messages: [{ role: 'system', content: systemPrompt }, ...openaiMessages],
    tools: aiTools,
    stream: true,
    temperature: settings.temperature ?? 0.7,
    max_tokens: maxTokens,
  }

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.apiKey}`,
      },
      body: JSON.stringify(requestBody),
    })

    if (!response.ok) {
      let errorMessage = `API error: ${response.status}`
      try {
        const errorBody = await response.json()
        if (errorBody.error?.message) {
          errorMessage = errorBody.error.message
        }
      } catch {
        // Ignore JSON parse errors
      }
      yield { type: 'error', error: errorMessage }
      return
    }

    const reader = response.body?.getReader()
    if (!reader) {
      yield { type: 'error', error: 'No response body' }
      return
    }

    const decoder = new TextDecoder()
    let buffer = ''
    let accumulatedContent = ''
    let sawToolCalls = false
    let finishReason: string | null = null
    const partialToolCalls: Map<number, PartialToolCall> = new Map()

    while (true) {
      const { done, value } = await reader.read()

      if (done) {
        break
      }

      buffer += decoder.decode(value, { stream: true })

      // Process complete SSE messages
      const lines = buffer.split('\n')
      buffer = lines.pop() || '' // Keep incomplete line in buffer

      for (const line of lines) {
        const trimmed = line.trim()

        if (!trimmed || trimmed === 'data: [DONE]') {
          continue
        }

        if (trimmed.startsWith('data: ')) {
          const jsonStr = trimmed.slice(6)
          try {
            const chunk: OpenAIStreamChunk = JSON.parse(jsonStr)

            // Some servers report failures (e.g. context too long) inside the stream.
            if (chunk.error) {
              yield { type: 'error', error: chunk.error.message || 'API error during streaming' }
              return
            }

            const choice = chunk.choices?.[0]

            if (!choice) continue

            // Handle content delta
            if (choice.delta.content) {
              accumulatedContent += choice.delta.content
              yield { type: 'content', content: accumulatedContent }
            }

            // Handle tool call deltas
            if (choice.delta.tool_calls) {
              for (const tcDelta of choice.delta.tool_calls) {
                const index = tcDelta.index

                if (!partialToolCalls.has(index)) {
                  partialToolCalls.set(index, {
                    id: tcDelta.id || '',
                    name: tcDelta.function?.name || '',
                    arguments: '',
                  })
                }

                const partial = partialToolCalls.get(index)!

                if (tcDelta.id) {
                  partial.id = tcDelta.id
                }
                if (tcDelta.function?.name) {
                  partial.name = tcDelta.function.name
                }
                if (tcDelta.function?.arguments) {
                  partial.arguments += tcDelta.function.arguments
                }
              }
            }

            // Check if stream is complete
            if (choice.finish_reason) {
              finishReason = choice.finish_reason
            }

            if (choice.finish_reason === 'tool_calls' || choice.finish_reason === 'stop') {
              // Convert partial tool calls to full tool calls
              if (partialToolCalls.size > 0) {
                const toolCalls: ToolCall[] = []

                for (const [, partial] of partialToolCalls) {
                  let args: Record<string, unknown> = {}
                  try {
                    args = JSON.parse(partial.arguments)
                  } catch {
                    console.warn('Failed to parse tool call arguments:', partial.arguments)
                  }

                  toolCalls.push({
                    id: partial.id,
                    name: partial.name,
                    arguments: args,
                    status: requiresApproval(partial.name) ? 'pending' : 'approved',
                  })
                }

                sawToolCalls = true
                yield { type: 'tool_calls', toolCalls }
              }
            }
          } catch (e) {
            console.warn('Failed to parse SSE chunk:', jsonStr, e)
          }
        }
      }
    }

    if (!accumulatedContent && !sawToolCalls) {
      yield {
        type: 'error',
        error: finishReason
          ? `The model returned an empty response (finish reason: ${finishReason}).`
          : 'The model returned an empty response.',
      }
      return
    }

    yield { type: 'done' }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    yield { type: 'error', error: message }
  }
}

/**
 * Continue conversation after tool results
 */
export async function* continueWithToolResults(
  messages: ChatMessage[],
  context: ConversationContext,
  options: ChatStreamOptions = {}
): AsyncGenerator<ChatStreamEvent> {
  // Reuse the same streaming logic
  yield* streamChatCompletion(messages, context, options)
}
