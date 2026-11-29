<template>
  <div class="backend-item">
    <div class="backend-header">
      <div class="backend-info">
        <h3 class="backend-name">{{ backend.name }}</h3>
        <p class="backend-type">{{ backendTypeLabel }}</p>
      </div>
      <div class="backend-actions">
        <button
          class="btn-icon"
          title="Test connection"
          aria-label="Test connection"
          :disabled="isTesting"
          @click="$emit('test')"
        >
          <span v-if="isTesting" class="spinner"></span>
          <AppIcon v-else name="plug" :size="14" />
        </button>
        <button class="btn-icon" title="Edit" aria-label="Edit" @click="$emit('edit')">
          <AppIcon name="pencil" :size="14" />
        </button>
        <button
          class="btn-icon btn-danger"
          title="Delete"
          aria-label="Delete"
          @click="$emit('delete')"
        >
          <AppIcon name="trash" :size="14" />
        </button>
      </div>
    </div>

    <div class="backend-details">
      <div class="detail-row">
        <span class="detail-label">Endpoint</span>
        <span class="detail-value endpoint" :title="backend.endpoint">{{ backend.endpoint }}</span>
      </div>
      <div class="detail-row">
        <span class="detail-label">Auth</span>
        <span class="detail-value">{{ authTypeLabel }}</span>
      </div>
    </div>

    <Transition name="reveal">
      <div v-if="testResult" class="test-result" :class="testResultClass">
        <AppIcon :name="testResult.valid ? 'check-circle' : 'x-circle'" :size="14" />
        <span>{{ testResult.valid ? 'Connection successful' : testResult.error }}</span>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import AppIcon from '@/components/ui/AppIcon.vue'
import { computed } from 'vue'
import type { BackendConfig } from '@/types/backends'
import { BACKEND_TYPE_LABELS, AUTH_TYPE_LABELS } from '@/types/backends'

interface Props {
  backend: BackendConfig
  isTesting?: boolean
  testResult?: { valid: boolean; error?: string; testing?: boolean } | null
}

const props = withDefaults(defineProps<Props>(), {
  isTesting: false,
  testResult: null,
})

defineEmits<{
  test: []
  edit: []
  delete: []
}>()

const backendTypeLabel = computed(() => {
  return (
    BACKEND_TYPE_LABELS[props.backend.type as keyof typeof BACKEND_TYPE_LABELS] ||
    props.backend.type
  )
})

const authTypeLabel = computed(() => {
  return (
    AUTH_TYPE_LABELS[props.backend.authType as keyof typeof AUTH_TYPE_LABELS] ||
    props.backend.authType
  )
})

const testResultClass = computed(() => {
  if (!props.testResult) return ''
  if (props.testResult.testing) return 'testing'
  return props.testResult.valid ? 'success' : 'error'
})
</script>

<style scoped>
.backend-item {
  margin-bottom: 8px;
  padding: 10px 10px 10px 12px;
  background: var(--color-bg-main);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  transition:
    border-color var(--dur-fast) ease,
    box-shadow var(--dur-base) ease;
}

.backend-item:hover,
.backend-item:focus-within {
  border-color: var(--color-border-strong);
  box-shadow: var(--shadow-sm);
}

.backend-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 8px;
}

.backend-info {
  flex: 1;
  min-width: 0;
}

.backend-name {
  margin: 0 0 1px;
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.backend-type {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

/* Actions stay quiet until the card is hovered or focused */
.backend-actions {
  display: flex;
  gap: 2px;
  flex-shrink: 0;
  margin: -3px -3px 0 0;
  opacity: 0.55;
  transition: opacity var(--dur-fast) ease;
}

.backend-item:hover .backend-actions,
.backend-item:focus-within .backend-actions {
  opacity: 1;
}

.backend-actions .spinner {
  width: 12px;
  height: 12px;
  color: var(--color-primary-text);
}

.backend-details {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 3px 10px;
  font-size: var(--text-sm);
}

.detail-row {
  display: contents;
}

.detail-label {
  color: var(--color-text-tertiary);
}

.detail-value {
  min-width: 0;
  color: var(--color-text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  user-select: text;
}

.detail-value.endpoint {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  line-height: 1.6;
}

.test-result {
  margin-top: 10px;
  align-items: center;
}
</style>
