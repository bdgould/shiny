<template>
  <div class="backend-list">
    <div class="list-header panel-header">
      <h2>Backends</h2>
      <button class="btn-primary btn-sm" @click="$emit('add')">
        <AppIcon name="plus" :size="12" />
        Add Backend
      </button>
    </div>

    <div v-if="connectionStore.isLoading" class="loading-state placeholder">
      <span class="spinner"></span>
      Loading backends...
    </div>

    <div v-else-if="connectionStore.error" class="error-state placeholder error">
      <p>{{ connectionStore.error }}</p>
      <button class="btn-secondary btn-sm" @click="connectionStore.loadBackends()">Retry</button>
    </div>

    <div v-else-if="!connectionStore.hasBackends" class="empty-state placeholder">
      <AppIcon name="plug" :size="22" class="placeholder-icon" />
      <p class="placeholder-title">No backends configured</p>
      <p class="empty-hint placeholder-hint">Click "Add Backend" to create your first connection</p>
    </div>

    <TransitionGroup v-else name="list" tag="div" class="backend-items">
      <BackendListItem
        v-for="backend in connectionStore.backends"
        :key="backend.id"
        :backend="backend"
        :is-testing="testingBackendId === backend.id"
        :test-result="testResults[backend.id]"
        @test="handleTest(backend.id)"
        @edit="$emit('edit', backend)"
        @delete="handleDelete(backend.id)"
      />
    </TransitionGroup>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useConnectionStore } from '@/stores/connection'
import BackendListItem from './BackendListItem.vue'
import AppIcon from '@/components/ui/AppIcon.vue'
import type { BackendConfig } from '@/types/backends'

const connectionStore = useConnectionStore()

defineEmits<{
  add: []
  edit: [backend: BackendConfig]
}>()

// Test connection state
const testingBackendId = ref<string | null>(null)
const testResults = ref<Record<string, { valid: boolean; error?: string; testing?: boolean }>>({})

async function handleTest(backendId: string) {
  testingBackendId.value = backendId
  testResults.value[backendId] = { valid: false, error: 'Testing...', testing: true }

  try {
    const result = await connectionStore.testConnection(backendId)
    testResults.value[backendId] = result

    // Clear result after 5 seconds
    setTimeout(() => {
      if (testResults.value[backendId]) {
        delete testResults.value[backendId]
      }
    }, 5000)
  } catch (error) {
    testResults.value[backendId] = {
      valid: false,
      error: error instanceof Error ? error.message : 'Test failed',
    }
  } finally {
    testingBackendId.value = null
  }
}

async function handleDelete(backendId: string) {
  if (!confirm('Are you sure you want to delete this backend?')) {
    return
  }

  try {
    await connectionStore.deleteBackend(backendId)
  } catch (error) {
    console.error('Failed to delete backend:', error)
    alert(error instanceof Error ? error.message : 'Failed to delete backend')
  }
}
</script>

<style scoped>
.backend-list {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.backend-items {
  position: relative;
  flex: 1;
  overflow-y: auto;
  padding: 10px;
}

.error-state .btn-secondary {
  margin-top: 8px;
}
</style>
