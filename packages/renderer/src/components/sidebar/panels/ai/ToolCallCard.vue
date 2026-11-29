<template>
  <div class="tool-call-card" :class="[`status-${toolCall.status}`]">
    <div class="tool-header" @click="toggleExpanded">
      <div class="tool-info">
        <button
          class="expand-toggle"
          :class="{ expanded }"
          :aria-label="expanded ? 'Collapse' : 'Expand'"
          :aria-expanded="expanded"
        >
          <AppIcon name="chevron-right" :size="12" />
        </button>
        <AppIcon :name="toolIcon" :size="13" class="tool-icon" :data-icon="toolIcon" />
        <span class="tool-name">{{ toolDisplayName }}</span>
        <span class="status-badge" :class="[`badge-${toolCall.status}`]">
          {{ statusLabel }}
        </span>
        <span v-if="formattedLatency" class="latency-badge">
          {{ formattedLatency }}
        </span>
      </div>
    </div>

    <Transition name="reveal">
      <div v-if="expanded" class="tool-body">
        <!-- Target backend display for backend-related tools -->
        <div v-if="targetBackend && usesBackend" class="target-backend">
          <span class="backend-label">Target:</span>
          <span class="backend-name">{{ targetBackend.name }}</span>
          <span class="backend-type">({{ targetBackend.type }})</span>
          <span class="backend-id">ID: {{ targetBackendId }}</span>
        </div>
        <div v-else-if="usesBackend && !targetBackend" class="target-backend warning">
          <span class="backend-label">Warning:</span>
          <span class="backend-name">No backend selected for current tab</span>
          <span class="backend-id">Tab backendId: {{ targetBackendId || 'null' }}</span>
        </div>

        <div class="tool-section">
          <div class="section-label">Input</div>
          <pre class="json-display">{{ formattedArguments }}</pre>
        </div>

        <div v-if="toolCall.result !== undefined" class="tool-section">
          <div class="section-label">Output</div>
          <pre class="json-display">{{ formattedResult }}</pre>
        </div>

        <div v-if="toolCall.error" class="tool-section">
          <div class="section-label error-label">Error</div>
          <pre class="json-display error-display">{{ toolCall.error }}</pre>
        </div>

        <div v-if="toolCall.status === 'pending'" class="tool-actions">
          <button
            class="action-btn approve-btn btn-primary btn-sm"
            :disabled="usesBackend && !targetBackend"
            @click="$emit('approve')"
          >
            Approve
          </button>
          <button class="action-btn reject-btn btn-secondary btn-sm" @click="$emit('reject')">
            Reject
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import AppIcon from '@/components/ui/AppIcon.vue'
import type { IconName } from '@/components/ui/icons'
import { ref, computed, watch } from 'vue'
import type { ToolCall } from '@/types/aiChat'
import { useTabsStore } from '@/stores/tabs'
import { useConnectionStore } from '@/stores/connection'

const props = defineProps<{
  toolCall: ToolCall
}>()

defineEmits<{
  approve: []
  reject: []
}>()

const tabsStore = useTabsStore()
const connectionStore = useConnectionStore()

const expanded = ref(props.toolCall.status === 'pending')

// Pending calls open so the user can review them; once approved or rejected, fold them away.
watch(
  () => props.toolCall.status,
  (status, previous) => {
    if (previous === 'pending' && status !== 'pending') {
      expanded.value = false
    }
  }
)

// Tools that require a backend connection
const backendTools = new Set([
  'searchOntology',
  'getClassDetails',
  'getPropertyDetails',
  'runSparqlQuery',
  'refreshOntologyCache',
])

const usesBackend = computed(() => backendTools.has(props.toolCall.name))

const targetBackendId = computed(() => {
  return tabsStore.activeTab?.backendId || null
})

const targetBackend = computed(() => {
  const backendId = targetBackendId.value
  if (!backendId) return null
  return connectionStore.backends.find((b) => b.id === backendId) || null
})

const toolDisplayName = computed(() => {
  const names: Record<string, string> = {
    searchOntology: 'Search Ontology',
    listOntologyElements: 'List Ontology Elements',
    getClassDetails: 'Get Class Details',
    getPropertyDetails: 'Get Property Details',
    runSparqlQuery: 'Run SPARQL Query',
    refreshOntologyCache: 'Refresh Ontology Cache',
    getQueryContext: 'Get Query Context',
    getCurrentQuery: 'Read Current Query',
    getQueryResults: 'Read Query Results',
    getAppSettings: 'Read App Settings',
  }
  return names[props.toolCall.name] || props.toolCall.name
})

const toolIcon = computed(() => {
  const icons: Record<string, IconName> = {
    searchOntology: 'search',
    listOntologyElements: 'list',
    getClassDetails: 'box',
    getPropertyDetails: 'link',
    runSparqlQuery: 'zap',
    refreshOntologyCache: 'refresh',
    getQueryContext: 'book',
    getCurrentQuery: 'file',
    getQueryResults: 'eye',
    getAppSettings: 'sliders',
  }
  return icons[props.toolCall.name] || 'wrench'
})

const statusLabel = computed(() => {
  const labels: Record<string, string> = {
    pending: 'Awaiting Approval',
    approved: 'Approved',
    rejected: 'Rejected',
    executing: 'Executing...',
    completed: 'Completed',
    error: 'Error',
  }
  return labels[props.toolCall.status] || props.toolCall.status
})

const formattedArguments = computed(() => {
  return JSON.stringify(props.toolCall.arguments, null, 2)
})

const formattedResult = computed(() => {
  return JSON.stringify(props.toolCall.result, null, 2)
})

const formattedLatency = computed(() => {
  const latency = props.toolCall.latencyMs
  if (latency === undefined) return null
  if (latency < 1000) {
    return `${latency}ms`
  }
  return `${(latency / 1000).toFixed(2)}s`
})

function toggleExpanded() {
  expanded.value = !expanded.value
}
</script>

<style scoped>
.tool-call-card {
  margin: 6px 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-main);
  overflow: hidden;
  transition: border-color var(--dur-base) ease;
}

/* Only a card that needs a decision, or failed, takes a coloured edge */
.tool-call-card.status-pending {
  border-color: var(--color-warning-border);
}

.tool-call-card.status-error {
  border-color: var(--color-error-border);
}

.tool-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px 8px 5px 5px;
  cursor: pointer;
  transition: background-color var(--dur-fast) ease;
}

.tool-header:hover {
  background: var(--color-bg-subtle);
}

.tool-info {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex: 1;
}

.tool-icon {
  color: var(--color-text-secondary);
}

.tool-name {
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.status-badge {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  font-size: var(--text-xs);
  font-weight: 500;
  white-space: nowrap;
  transition:
    background-color var(--dur-base) ease,
    color var(--dur-base) ease;
}

.badge-pending {
  background: var(--color-warning-alpha);
  color: var(--color-warning);
}

.badge-approved,
.badge-executing {
  background: var(--color-primary-alpha);
  color: var(--color-primary-text);
}

.badge-executing {
  animation: pulse-dot 1.4s ease-in-out infinite;
}

.badge-completed {
  background: var(--color-success-alpha);
  color: var(--color-success);
}

.badge-rejected,
.badge-error {
  background: var(--color-error-alpha);
  color: var(--color-error);
}

.latency-badge {
  flex-shrink: 0;
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
  color: var(--color-text-tertiary);
}

.expand-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  padding: 0;
  background: none;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--color-text-tertiary);
  transition: transform var(--dur-base) var(--ease-out);
}

.expand-toggle.expanded {
  transform: rotate(90deg);
}

@media (prefers-reduced-motion: reduce) {
  .expand-toggle {
    transition: none;
  }
}

.tool-body {
  padding: 10px;
  border-top: 1px solid var(--color-border);
}

.target-backend {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 2px 6px;
  margin-bottom: 10px;
  padding: 6px 8px;
  background: var(--color-bg-subtle);
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
}

.target-backend.warning {
  background: var(--color-warning-alpha);
}

.backend-label {
  color: var(--color-text-secondary);
}

.backend-name {
  color: var(--color-text-primary);
  font-weight: 600;
}

.backend-type {
  color: var(--color-text-secondary);
}

.backend-id {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--color-text-tertiary);
}

.target-backend.warning .backend-name {
  color: var(--color-warning);
}

.tool-section {
  margin-bottom: 10px;
}

.tool-section:last-child {
  margin-bottom: 0;
}

.section-label {
  margin-bottom: 4px;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.error-label {
  color: var(--color-error);
}

.json-display {
  max-height: 200px;
  margin: 0;
  padding: 8px;
  background: var(--color-bg-subtle);
  border-radius: var(--radius-sm);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  line-height: 1.5;
  color: var(--color-text-primary);
  white-space: pre-wrap;
  word-break: break-all;
  overflow: auto;
}

.error-display {
  color: var(--color-error);
}

.tool-actions {
  display: flex;
  gap: 6px;
  margin-top: 10px;
}

.action-btn {
  flex: 1;
}
</style>
