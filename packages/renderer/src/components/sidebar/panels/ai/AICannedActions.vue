<template>
  <div class="canned-actions">
    <button
      v-for="action in actions"
      :key="action.label"
      class="action-button"
      :disabled="disabled"
      @click="$emit('action', action.prompt)"
    >
      {{ action.label }}
    </button>
  </div>
</template>

<script setup lang="ts">
import type { QuickAction } from '@/types/aiChat'

defineProps<{
  disabled?: boolean
}>()

defineEmits<{
  action: [prompt: string]
}>()

const actions: QuickAction[] = [
  {
    label: 'Explain Query',
    prompt: 'Please explain what this SPARQL query does step by step.',
  },
  {
    label: 'Optimize Query',
    prompt: 'Can you suggest optimizations for this query to improve performance?',
  },
  {
    label: 'Find Errors',
    prompt: 'Please review this query for potential errors or issues.',
  },
  {
    label: 'Fix Syntax',
    prompt: 'Check this query for syntax errors and suggest fixes.',
  },
]
</script>

<style scoped>
.canned-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 10px 14px 0;
}

.action-button {
  height: var(--control-sm);
  padding: 0 10px;
  font-size: var(--text-sm);
  font-weight: 500;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-secondary);
  white-space: nowrap;
  transition:
    background-color var(--dur-fast) ease,
    border-color var(--dur-fast) ease,
    color var(--dur-fast) ease,
    transform var(--dur-fast) var(--ease-out);
}

.action-button:hover:not(:disabled) {
  background: var(--color-primary-alpha);
  border-color: transparent;
  color: var(--color-primary-text);
}

.action-button:active:not(:disabled) {
  transform: scale(var(--scale-press));
}

.action-button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
