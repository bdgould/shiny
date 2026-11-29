<template>
  <div class="ask-badge-view">
    <div :class="['ask-badge', result ? 'success' : 'error']">
      <CheckIcon v-if="result" class="badge-icon" />
      <XIcon v-else class="badge-icon" />
      <span class="badge-text">{{ result ? 'YES' : 'NO' }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import CheckIcon from './icons/CheckIcon.vue'
import XIcon from './icons/XIcon.vue'

const props = defineProps<{
  result: {
    head: any
    boolean: boolean
  }
}>()

// Extract boolean value
const result = computed(() => props.result.boolean)
</script>

<style scoped>
.ask-badge-view {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  padding: 24px;
}

.ask-badge {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 32px 18px 24px;
  border: 1px solid;
  border-radius: var(--radius-lg);
  animation: pop-in var(--dur-slow) var(--ease-out) both;
}

.ask-badge.success {
  background: var(--color-success-alpha);
  border-color: var(--color-success-border);
  color: var(--color-success);
}

.ask-badge.error {
  background: var(--color-error-alpha);
  border-color: var(--color-error-border);
  color: var(--color-error);
}

.badge-icon {
  width: 36px;
  height: 36px;
}

.badge-text {
  font-size: 32px;
  font-weight: 700;
  letter-spacing: 0.04em;
  line-height: 1;
}
</style>
