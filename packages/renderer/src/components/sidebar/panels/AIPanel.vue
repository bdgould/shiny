<template>
  <div class="ai-panel">
    <AIChatHeader
      :is-configured="aiChatStore.isConfigured"
      :has-messages="aiChatStore.hasMessages"
      @clear="handleClear"
    />

    <!-- Not configured warning -->
    <div v-if="!aiChatStore.isConfigured" class="config-warning">
      <AppIcon name="alert" :size="15" class="warning-icon" />
      <div class="warning-text">
        AI is not configured. Please configure your API key in
        <button class="link-button btn-link" @click="openAISettings">Settings</button>.
      </div>
    </div>

    <AIChatMessages
      :messages="aiChatStore.messages"
      @approve-tool-call="handleApproveToolCall"
      @reject-tool-call="handleRejectToolCall"
    />

    <!-- Compaction notice -->
    <Transition name="reveal">
      <div v-if="compactionNotice" class="compaction-notice">{{ compactionNotice }}</div>
    </Transition>

    <!-- Error display -->
    <Transition name="reveal">
      <div v-if="aiChatStore.error" class="error-banner">
        <span class="error-text">{{ aiChatStore.error }}</span>
        <button class="dismiss-button btn-ghost btn-sm" @click="aiChatStore.setError(null)">
          Dismiss
        </button>
      </div>
    </Transition>

    <AICannedActions
      :disabled="
        !aiChatStore.isConfigured || aiChatStore.isLoading || aiChatStore.hasPendingToolCalls
      "
      @action="handleQuickAction"
    />

    <AIChatInput
      :disabled="
        !aiChatStore.isConfigured || aiChatStore.isLoading || aiChatStore.hasPendingToolCalls
      "
      :placeholder="inputPlaceholder"
      @send="handleSendMessage"
    />
  </div>
</template>

<script setup lang="ts">
import AppIcon from '@/components/ui/AppIcon.vue'
import { computed } from 'vue'
import { useAIChatStore } from '@/stores/aiChat'
import { useTabsStore } from '@/stores/tabs'
import { useConnectionStore } from '@/stores/connection'
import { streamChatCompletion, continueWithToolResults } from '@/services/ai/aiChatService'
import { executeTool } from '@/services/ai/toolExecutor'
import { requiresApproval } from '@/services/ai/aiTools'
import type { ToolCall } from '@/types/aiChat'
import AIChatHeader from './ai/AIChatHeader.vue'
import AIChatMessages from './ai/AIChatMessages.vue'
import AICannedActions from './ai/AICannedActions.vue'
import AIChatInput from './ai/AIChatInput.vue'

const aiChatStore = useAIChatStore()
const tabsStore = useTabsStore()
const connectionStore = useConnectionStore()

const inputPlaceholder = computed(() => {
  if (!aiChatStore.isConfigured) {
    return 'Configure AI to start chatting...'
  }
  if (aiChatStore.hasPendingToolCalls) {
    return 'Approve or reject pending tool calls...'
  }
  if (aiChatStore.isLoading) {
    return 'Waiting for response...'
  }
  return 'Ask about your SPARQL query...'
})

const compactionNotice = computed(() => {
  if (aiChatStore.omittedTurns > 0) {
    const n = aiChatStore.omittedTurns
    return `${n} older ${n === 1 ? 'turn is' : 'turns are'} not being sent to the model, to fit its context budget.`
  }
  if (aiChatStore.summary) {
    return 'Older turns are sent to the model as a summary, to fit its context budget.'
  }
  return null
})

function openAISettings() {
  const existingTab = tabsStore.tabs.find((tab) => tab.settingsType === 'ai')
  if (existingTab) {
    tabsStore.setActiveTab(existingTab.id)
  } else {
    tabsStore.createTab({
      isSettings: true,
      settingsType: 'ai',
    })
  }
}

function handleClear() {
  aiChatStore.clearConversation()
}

async function handleSendMessage(content: string) {
  await sendMessageAndStream(content)
}

async function handleQuickAction(prompt: string) {
  await sendMessageAndStream(prompt)
}

async function sendMessageAndStream(content: string) {
  if (!aiChatStore.isConfigured) {
    aiChatStore.setError('Please configure your AI API key in settings.')
    return
  }

  // Add user message
  aiChatStore.addUserMessage(content)
  aiChatStore.setError(null)

  await streamAssistantTurn(streamChatCompletion)
}

/**
 * Stream one assistant turn into a new message, then run any tool calls it
 * made that do not need approval.
 */
async function streamAssistantTurn(
  startStream: typeof streamChatCompletion | typeof continueWithToolResults
) {
  aiChatStore.setLoading(true)
  aiChatStore.setStreaming(true)

  const streamingMessage = aiChatStore.startStreamingMessage()
  const context = aiChatStore.buildContext()

  try {
    let accumulatedContent = ''
    let toolCalls: ToolCall[] = []

    const stream = startStream(aiChatStore.messages.slice(0, -1), context, {
      summary: aiChatStore.summary,
    })
    for await (const chunk of stream) {
      if (chunk.type === 'content' && chunk.content !== undefined) {
        accumulatedContent = chunk.content
        aiChatStore.updateStreamingMessage(streamingMessage.id, accumulatedContent)
      } else if (chunk.type === 'tool_calls' && chunk.toolCalls) {
        toolCalls = chunk.toolCalls
        aiChatStore.updateStreamingMessage(streamingMessage.id, accumulatedContent, toolCalls)
      } else if (chunk.type === 'compaction' && chunk.compaction) {
        aiChatStore.applyCompaction(chunk.compaction)
      } else if (chunk.type === 'error' && chunk.error) {
        aiChatStore.setError(chunk.error)
        break
      }
    }

    finishStreamingMessage(streamingMessage.id, accumulatedContent, toolCalls)

    // Process tool calls that don't require approval
    if (toolCalls.length > 0) {
      await processAutoApprovedToolCalls(streamingMessage.id, toolCalls)
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'An error occurred'
    aiChatStore.setError(errorMessage)
  } finally {
    aiChatStore.setLoading(false)
    aiChatStore.setStreaming(false)
  }
}

/**
 * Finalize a streamed assistant turn, or discard it if it produced nothing
 * (an empty turn would otherwise be replayed to the API on every later request).
 */
function finishStreamingMessage(messageId: string, content: string, toolCalls: ToolCall[]) {
  if (!content && toolCalls.length === 0) {
    aiChatStore.removeMessage(messageId)
  } else {
    aiChatStore.finalizeStreamingMessage(messageId)
  }
}

async function processAutoApprovedToolCalls(messageId: string, toolCalls: ToolCall[]) {
  const autoApprovedCalls = toolCalls.filter((tc) => !requiresApproval(tc.name))

  // Execute all auto-approved tool calls first (without triggering continueConversation)
  for (const toolCall of autoApprovedCalls) {
    await executeToolCallOnly(messageId, toolCall.id)
  }

  // After all auto-approved tools are done, check if we should continue
  // Only continue if there are no pending (approval-required) tool calls left
  if (aiChatStore.pendingToolCalls.length === 0) {
    await continueConversation()
  }
}

async function handleApproveToolCall(messageId: string, toolCallId: string) {
  await executeToolCallOnly(messageId, toolCallId)

  // After manual approval, check if we should continue
  if (aiChatStore.pendingToolCalls.length === 0) {
    await continueConversation()
  }
}

async function handleRejectToolCall(messageId: string, toolCallId: string) {
  aiChatStore.updateToolCallStatus(messageId, toolCallId, 'rejected')

  // Add a tool result message indicating rejection
  aiChatStore.addToolMessage(toolCallId, JSON.stringify({ error: 'Tool call rejected by user' }))

  // Check if we should continue (no more pending approvals)
  if (aiChatStore.pendingToolCalls.length === 0) {
    await continueConversation()
  }
}

/**
 * Execute a tool call without automatically continuing the conversation.
 * Used by processAutoApprovedToolCalls and handleApproveToolCall.
 */
async function executeToolCallOnly(messageId: string, toolCallId: string) {
  const found = aiChatStore.findToolCall(toolCallId)
  if (!found) return

  const { toolCall } = found

  // The active tab is the source of truth for the backend, query and results
  const tab = tabsStore.activeTab
  const backendId = tab?.backendId || null

  // Track execution timing
  const startedAt = Date.now()

  // Update status to executing with start time
  aiChatStore.updateToolCallStatus(messageId, toolCallId, 'executing', undefined, undefined, {
    startedAt,
  })
  aiChatStore.setLoading(true)

  try {
    // Pass the backend ID explicitly to avoid Pinia store access issues in services
    const result = await executeTool(toolCall, {
      backendId,
      tab,
      backends: connectionStore.backends,
    })

    const completedAt = Date.now()
    const latencyMs = completedAt - startedAt

    if (result.success) {
      aiChatStore.updateToolCallStatus(
        messageId,
        toolCallId,
        'completed',
        result.result,
        undefined,
        {
          completedAt,
          latencyMs,
        }
      )
      aiChatStore.addToolMessage(toolCallId, JSON.stringify(result.result))
    } else {
      aiChatStore.updateToolCallStatus(messageId, toolCallId, 'error', undefined, result.error, {
        completedAt,
        latencyMs,
      })
      aiChatStore.addToolMessage(toolCallId, JSON.stringify({ error: result.error }))
    }
  } catch (error) {
    const completedAt = Date.now()
    const latencyMs = completedAt - startedAt
    const errorMessage = error instanceof Error ? error.message : 'Tool execution failed'
    aiChatStore.updateToolCallStatus(messageId, toolCallId, 'error', undefined, errorMessage, {
      completedAt,
      latencyMs,
    })
    aiChatStore.addToolMessage(toolCallId, JSON.stringify({ error: errorMessage }))
  } finally {
    aiChatStore.setLoading(false)
  }
}

async function continueConversation() {
  await streamAssistantTurn(continueWithToolResults)
}
</script>

<style scoped>
.ai-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.config-warning {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 14px;
  background: var(--color-warning-alpha);
  border-bottom: 1px solid var(--color-warning-border);
}

.warning-icon {
  margin-top: 1px;
  color: var(--color-warning);
}

.warning-text {
  font-size: var(--text-sm);
  line-height: 1.5;
  color: var(--color-text-primary);
}

.link-button {
  padding: 0;
}

.compaction-notice {
  padding: 6px 14px;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  border-top: 1px solid var(--color-border);
}

.error-banner {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 8px 8px 14px;
  background: var(--color-error-alpha);
  border-top: 1px solid var(--color-error-border);
}

.error-text {
  padding-top: 5px;
  font-size: var(--text-sm);
  line-height: 1.45;
  color: var(--color-error);
  word-break: break-word;
  user-select: text;
}

.dismiss-button {
  flex-shrink: 0;
  color: var(--color-error);
}
</style>
