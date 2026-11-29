<template>
  <div class="chat-message" :class="[`role-${message.role}`]">
    <!-- User message -->
    <div v-if="message.role === 'user'" class="message-bubble user-bubble">
      <div class="message-content">{{ message.content }}</div>
    </div>

    <!-- Assistant message -->
    <div v-else-if="message.role === 'assistant'" class="message-bubble assistant-bubble">
      <div
        v-if="message.content"
        class="message-content markdown-content"
        @click="handleContentClick"
        v-html="renderedContent"
      ></div>
      <div v-if="message.isStreaming && !message.content" class="typing-indicator">
        <span></span>
        <span></span>
        <span></span>
      </div>

      <!-- Tool calls -->
      <div v-if="message.toolCalls && message.toolCalls.length > 0" class="tool-calls">
        <ToolCallCard
          v-for="toolCall in message.toolCalls"
          :key="toolCall.id"
          :tool-call="toolCall"
          @approve="$emit('approveToolCall', toolCall.id)"
          @reject="$emit('rejectToolCall', toolCall.id)"
        />
      </div>
    </div>

    <!-- Tool result message (hidden from UI, handled internally) -->
    <div v-else-if="message.role === 'tool'" class="tool-result-indicator">
      Tool result received
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { ChatMessage } from '@/types/aiChat'
import ToolCallCard from './ToolCallCard.vue'
import { renderMarkdown, decodeHtmlEntities } from '@/services/markdown/markdownRenderer'

const props = defineProps<{
  message: ChatMessage
}>()

defineEmits<{
  approveToolCall: [toolCallId: string]
  rejectToolCall: [toolCallId: string]
}>()

/**
 * Handle clicks on dynamically rendered content (event delegation)
 */
function handleContentClick(event: MouseEvent) {
  const target = event.target as HTMLElement
  if (target.classList.contains('copy-code-btn')) {
    const code = target.dataset.code
    if (code) {
      copyToClipboard(decodeHtmlEntities(code), target)
    }
  }
}

/**
 * Copy text to clipboard with visual feedback
 */
async function copyToClipboard(text: string, button: HTMLElement) {
  try {
    await navigator.clipboard.writeText(text)
    button.textContent = 'Copied'
    button.classList.add('copied')
    setTimeout(() => {
      button.textContent = 'Copy'
      button.classList.remove('copied')
    }, 2000)
  } catch (err) {
    console.error('Failed to copy to clipboard:', err)
  }
}

const renderedContent = computed(() => {
  return renderMarkdown(props.message.content)
})
</script>

<style scoped>
.chat-message {
  display: flex;
  margin-bottom: 12px;
  animation: rise-in var(--dur-slow) var(--ease-out) both;
}

.chat-message.role-user {
  justify-content: flex-end;
}

.chat-message.role-assistant {
  justify-content: flex-start;
}

.chat-message.role-tool {
  display: none;
}

.message-bubble {
  font-size: var(--text-base);
  line-height: 1.55;
  user-select: text;
}

.user-bubble {
  max-width: 85%;
  padding: 7px 11px;
  border-radius: var(--radius-lg);
  border-bottom-right-radius: var(--radius-sm);
  background: var(--color-primary);
  color: var(--color-text-on-primary);
}

/* The assistant writes on the panel itself: no bubble, full width */
.assistant-bubble {
  width: 100%;
  min-width: 0;
  color: var(--color-text-primary);
}

.message-content {
  word-wrap: break-word;
}

.user-bubble .message-content {
  white-space: pre-wrap;
}

/* Markdown styles */
.markdown-content :deep(.code-block-wrapper) {
  position: relative;
  margin: 8px 0;
}

.markdown-content :deep(.copy-code-btn) {
  position: absolute;
  top: 5px;
  right: 5px;
  padding: 2px 8px;
  font-size: var(--text-xs);
  font-family: inherit;
  background: var(--color-bg-elevated);
  color: var(--color-text-secondary);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-sm);
  opacity: 0;
  transition:
    opacity var(--dur-fast) ease,
    color var(--dur-fast) ease,
    border-color var(--dur-fast) ease;
}

.markdown-content :deep(.code-block-wrapper:hover .copy-code-btn),
.markdown-content :deep(.copy-code-btn:focus-visible),
.markdown-content :deep(.copy-code-btn.copied) {
  opacity: 1;
}

.markdown-content :deep(.copy-code-btn:hover) {
  color: var(--color-text-primary);
}

.markdown-content :deep(.copy-code-btn.copied) {
  color: var(--color-success);
  border-color: var(--color-success-border);
}

.markdown-content :deep(pre) {
  width: 100%;
  margin: 0;
  padding: 10px 12px;
  background: var(--color-bg-main);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  overflow-x: auto;
  box-sizing: border-box;
}

.markdown-content :deep(code) {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
}

.markdown-content :deep(pre code) {
  background: none;
  padding: 0;
}

.markdown-content :deep(code:not(pre code)) {
  padding: 1px 5px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-active);
}

.markdown-content :deep(a) {
  color: var(--color-primary-text);
  text-decoration: none;
}

.markdown-content :deep(a:hover) {
  text-decoration: underline;
}

.markdown-content :deep(strong) {
  font-weight: 600;
}

.markdown-content :deep(em) {
  font-style: italic;
}

/* Headers */
.markdown-content :deep(h1),
.markdown-content :deep(h2),
.markdown-content :deep(h3),
.markdown-content :deep(h4),
.markdown-content :deep(h5),
.markdown-content :deep(h6) {
  margin: 16px 0 8px 0;
  font-weight: 600;
  line-height: 1.3;
}

.markdown-content :deep(h1) {
  font-size: 1.5em;
}

.markdown-content :deep(h2) {
  font-size: 1.3em;
}

.markdown-content :deep(h3) {
  font-size: 1.15em;
}

.markdown-content :deep(h4),
.markdown-content :deep(h5),
.markdown-content :deep(h6) {
  font-size: 1em;
}

.markdown-content :deep(h1:first-child),
.markdown-content :deep(h2:first-child),
.markdown-content :deep(h3:first-child),
.markdown-content :deep(h4:first-child),
.markdown-content :deep(h5:first-child),
.markdown-content :deep(h6:first-child) {
  margin-top: 0;
}

/* Paragraphs */
.markdown-content :deep(p) {
  margin: 8px 0;
}

.markdown-content :deep(p:first-child) {
  margin-top: 0;
}

.markdown-content :deep(p:last-child) {
  margin-bottom: 0;
}

/* Lists */
.markdown-content :deep(ul),
.markdown-content :deep(ol) {
  margin: 8px 0;
  padding-left: 24px;
}

.markdown-content :deep(li) {
  margin: 4px 0;
}

.markdown-content :deep(ul) {
  list-style-type: disc;
}

.markdown-content :deep(ol) {
  list-style-type: decimal;
}

.markdown-content :deep(li > ul),
.markdown-content :deep(li > ol) {
  margin: 4px 0;
}

/* Blockquotes */
.markdown-content :deep(blockquote) {
  margin: 8px 0;
  padding: 8px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-subtle);
  color: var(--color-text-secondary);
}

.markdown-content :deep(blockquote p) {
  margin: 0;
}

/* Tables */
.markdown-content :deep(table) {
  border-collapse: collapse;
  margin: 8px 0;
  width: 100%;
  font-size: var(--text-sm);
}

.markdown-content :deep(th),
.markdown-content :deep(td) {
  border: 1px solid var(--color-border);
  padding: 6px 10px;
  text-align: left;
}

.markdown-content :deep(th) {
  background: var(--color-bg-subtle);
  font-weight: 600;
}

.markdown-content :deep(tr:nth-child(even)) {
  background: var(--color-bg-subtle);
}

/* Horizontal rule */
.markdown-content :deep(hr) {
  border: none;
  border-top: 1px solid var(--color-border);
  margin: 16px 0;
}

/* Typing indicator */
.typing-indicator {
  display: flex;
  gap: 4px;
  padding: 8px 0;
}

.typing-indicator span {
  width: 6px;
  height: 6px;
  background: var(--color-text-tertiary);
  border-radius: 50%;
  animation: pulse-dot 1.2s infinite ease-in-out both;
}

.typing-indicator span:nth-child(2) {
  animation-delay: 0.15s;
}

.typing-indicator span:nth-child(3) {
  animation-delay: 0.3s;
}

/* Tool calls section */
.tool-calls {
  margin-top: 8px;
}

.tool-result-indicator {
  display: none;
}
</style>
