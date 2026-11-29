<template>
  <div class="chat-header panel-header">
    <div class="header-left">
      <h2 class="header-title">AI Assistant</h2>
      <span class="status-dot" :class="{ configured: isConfigured }" :title="statusTitle"></span>
    </div>
    <div class="header-right">
      <button
        v-if="hasMessages"
        class="clear-button btn-icon"
        title="Clear conversation"
        aria-label="Clear conversation"
        @click="$emit('clear')"
      >
        <AppIcon name="trash" :size="14" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import AppIcon from '@/components/ui/AppIcon.vue'
import { computed } from 'vue'

const props = defineProps<{
  isConfigured: boolean
  hasMessages: boolean
}>()

defineEmits<{
  clear: []
}>()

const statusTitle = computed(() => {
  return props.isConfigured ? 'API configured' : 'API not configured - click to configure'
})
</script>

<style scoped>
.header-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.status-dot {
  width: 7px;
  height: 7px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--color-text-tertiary);
  transition: background-color var(--dur-base) ease;
}

.status-dot.configured {
  background: var(--color-success);
}

.header-right {
  display: flex;
  align-items: center;
  gap: 4px;
}
</style>
