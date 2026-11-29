<template>
  <Teleport to="body">
    <Transition name="dialog">
      <div v-if="open" class="dialog-overlay" @click="handleOverlayClick">
        <div class="dialog" role="dialog" aria-modal="true" :aria-label="title" @click.stop>
          <div class="dialog-header">
            <h3>{{ title }}</h3>
            <button class="btn-close btn-icon" aria-label="Close dialog" @click="close">
              <AppIcon name="close" :size="14" />
            </button>
          </div>
          <div class="dialog-content">
            <div class="format-options">
              <button
                v-for="format in formats"
                :key="format.value"
                class="format-option"
                @click="selectFormat(format.value)"
              >
                <span class="format-label">{{ format.label }}</span>
                <span class="format-extension">.{{ getExtension(format.value) }}</span>
              </button>
            </div>
          </div>
          <div class="dialog-footer">
            <button class="btn-secondary" @click="close">Cancel</button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { onUnmounted, watch } from 'vue'
import AppIcon from '@/components/ui/AppIcon.vue'
import { FORMAT_EXTENSIONS } from '@/utils/serializeResults'

interface Format {
  value: string
  label: string
}

interface Props {
  formats: ReadonlyArray<Format>
  open: boolean
  title?: string
}

interface Emits {
  (e: 'select', format: string): void
  (e: 'close'): void
}

const props = withDefaults(defineProps<Props>(), { title: 'Select Export Format' })
const emit = defineEmits<Emits>()

function close() {
  emit('close')
}

function selectFormat(format: string) {
  emit('select', format)
}

function handleOverlayClick() {
  close()
}

// Escape dismisses the dialog while it is open
function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') close()
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) document.addEventListener('keydown', handleKeydown)
    else document.removeEventListener('keydown', handleKeydown)
  },
  { immediate: true }
)

onUnmounted(() => document.removeEventListener('keydown', handleKeydown))

function getExtension(format: string): string {
  return FORMAT_EXTENSIONS[format] || format
}
</script>

<style scoped>
.dialog-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--color-bg-scrim);
}

.dialog {
  display: flex;
  flex-direction: column;
  width: 90%;
  max-width: 380px;
  max-height: 80vh;
  overflow: hidden;
  background: var(--color-bg-elevated);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
}

.dialog-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 10px 4px 16px;
}

.dialog-header h3 {
  margin: 0;
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}

.dialog-content {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
}

.format-options {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.format-option {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 8px 10px;
  background: transparent;
  border: none;
  border-radius: var(--radius-md);
  color: var(--color-text-primary);
  font-size: var(--text-base);
  text-align: left;
  transition: background-color var(--dur-fast) ease;
}

.format-option:hover,
.format-option:focus-visible {
  background: var(--color-bg-hover);
}

.format-label {
  font-weight: 500;
}

.format-extension {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 10px 12px;
  border-top: 1px solid var(--color-border);
}
</style>
