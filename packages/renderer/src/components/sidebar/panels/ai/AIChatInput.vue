<template>
  <div class="chat-input-container">
    <div class="input-wrapper">
      <textarea
        ref="textareaRef"
        v-model="inputValue"
        class="chat-textarea"
        :placeholder="placeholder"
        :disabled="disabled"
        rows="1"
        @keydown="handleKeydown"
        @input="autoResize"
      ></textarea>
      <button
        class="send-button"
        :disabled="disabled || !inputValue.trim()"
        :aria-label="'Send message'"
        @click="sendMessage"
      >
        <AppIcon name="send" :size="15" />
      </button>
    </div>
    <div class="input-hint">
      <kbd>Enter</kbd> to send, <kbd>Shift</kbd>+<kbd>Enter</kbd> for new line
    </div>
  </div>
</template>

<script setup lang="ts">
import AppIcon from '@/components/ui/AppIcon.vue'
import { ref, nextTick, onMounted, watch } from 'vue'
import { useSidebarStore } from '@/stores/sidebar'

defineProps<{
  disabled?: boolean
  placeholder?: string
}>()

const emit = defineEmits<{
  send: [message: string]
}>()

const inputValue = ref('')
const textareaRef = ref<HTMLTextAreaElement | null>(null)
const sidebarStore = useSidebarStore()

// The AI shortcut asks for focus; the panel may still be animating in when it does
function focusIfRequested() {
  if (!sidebarStore.aiInputFocusRequested || !textareaRef.value) return
  sidebarStore.clearAIInputFocusRequest()
  textareaRef.value.focus()
}

onMounted(focusIfRequested)
watch(
  () => sidebarStore.aiInputFocusRequested,
  () => void nextTick(focusIfRequested)
)

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    sendMessage()
  }
}

function sendMessage() {
  const message = inputValue.value.trim()
  if (message) {
    emit('send', message)
    inputValue.value = ''
    nextTick(() => {
      autoResize()
    })
  }
}

function autoResize() {
  const textarea = textareaRef.value
  if (textarea) {
    // Reset height to auto to get the correct scrollHeight
    textarea.style.height = 'auto'
    // Set height to scrollHeight, capped at max height
    const maxHeight = 150
    const newHeight = Math.min(textarea.scrollHeight, maxHeight)
    textarea.style.height = `${newHeight}px`
  }
}

/**
 * Focus the input (called from parent)
 */
function focus() {
  textareaRef.value?.focus()
}

/**
 * Set the input value programmatically (for quick actions)
 */
function setValue(value: string) {
  inputValue.value = value
  nextTick(() => {
    autoResize()
    focus()
  })
}

defineExpose({
  focus,
  setValue,
})
</script>

<style scoped>
.chat-input-container {
  padding: 10px 14px 12px;
}

.input-wrapper {
  display: flex;
  align-items: flex-end;
  gap: 6px;
  padding: 5px 5px 5px 10px;
  background: var(--color-bg-input);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-lg);
  transition:
    border-color var(--dur-fast) ease,
    box-shadow var(--dur-fast) ease;
}

.input-wrapper:focus-within {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 3px var(--color-primary-alpha);
}

.chat-textarea {
  flex: 1;
  min-height: 28px;
  max-height: 150px;
  padding: 4px 0;
  border: none;
  background: transparent;
  resize: none;
  font-size: var(--text-base);
  line-height: 20px;
  color: var(--color-text-primary);
  overflow-y: auto;
}

.chat-textarea:focus {
  outline: none;
}

.chat-textarea:disabled {
  cursor: not-allowed;
}

/* Send lights up only when there is something to send */
.send-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  border: none;
  border-radius: var(--radius-md);
  background: var(--color-primary);
  color: var(--color-text-on-primary);
  transition:
    background-color var(--dur-fast) ease,
    color var(--dur-fast) ease,
    transform var(--dur-fast) var(--ease-out);
}

.send-button:hover:not(:disabled) {
  background: var(--color-primary-hover);
}

.send-button:active:not(:disabled) {
  transform: scale(0.92);
}

.send-button:disabled {
  background: var(--color-bg-active);
  color: var(--color-text-tertiary);
  cursor: not-allowed;
}

.input-hint {
  margin-top: 6px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  text-align: center;
}

.input-hint kbd {
  height: 16px;
  padding: 0 4px;
  font-size: 10px;
}
</style>
