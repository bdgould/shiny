<template>
  <div class="results-view">
    <!-- View toggle toolbar, with the query type on the right -->
    <div v-if="queryType" class="view-toolbar">
      <div class="view-switch" role="group" aria-label="Result view">
        <!-- SELECT query views -->
        <template v-if="queryType === 'SELECT'">
          <button
            :class="{ active: currentView === 'table' }"
            class="view-button"
            @click="queryStore.setSelectView('table')"
          >
            <TableIcon />
            <span>Table</span>
          </button>
          <button
            :class="{ active: currentView === 'json' }"
            class="view-button"
            @click="queryStore.setSelectView('json')"
          >
            <CodeIcon />
            <span>JSON</span>
          </button>
        </template>

        <!-- CONSTRUCT/DESCRIBE query views -->
        <template v-if="isConstruct">
          <button
            :class="{ active: currentView === 'entity-table' }"
            class="view-button"
            @click="queryStore.setConstructView('entity-table')"
          >
            <TableIcon />
            <span>Entity View</span>
          </button>
          <button
            :class="{ active: currentView === 'turtle' }"
            class="view-button"
            @click="queryStore.setConstructView('turtle')"
          >
            <span>Turtle</span>
          </button>
          <button
            :class="{ active: currentView === 'ntriples' }"
            class="view-button"
            @click="queryStore.setConstructView('ntriples')"
          >
            <span>N-Triples</span>
          </button>
          <button
            :class="{ active: currentView === 'nquads' }"
            class="view-button"
            @click="queryStore.setConstructView('nquads')"
          >
            <span>N-Quads</span>
          </button>
          <button
            :class="{ active: currentView === 'jsonld' }"
            class="view-button"
            @click="queryStore.setConstructView('jsonld')"
          >
            <span>JSON-LD</span>
          </button>
        </template>

        <!-- ASK query views -->
        <template v-if="queryType === 'ASK'">
          <button
            :class="{ active: currentView === 'badge' }"
            class="view-button"
            @click="queryStore.setAskView('badge')"
          >
            <span>Badge</span>
          </button>
          <button
            :class="{ active: currentView === 'json' }"
            class="view-button"
            @click="queryStore.setAskView('json')"
          >
            <CodeIcon />
            <span>JSON</span>
          </button>
        </template>
      </div>
      <span class="query-type-badge badge accent">{{ queryType }}</span>
    </div>

    <!-- Dynamic View Rendering -->
    <div :key="`${queryType}:${currentView}`" class="view-content">
      <!-- SELECT views -->
      <SelectTableView
        v-if="queryType === 'SELECT' && currentView === 'table'"
        :results="results.data"
      />
      <JsonView v-else-if="queryType === 'SELECT' && currentView === 'json'" :data="results.data" />

      <!-- CONSTRUCT/DESCRIBE views -->
      <ConstructEntityTableView
        v-else-if="isConstruct && currentView === 'entity-table'"
        :turtle-data="results.data"
      />
      <RdfSerializationView
        v-else-if="isConstruct && constructSerializationFormat"
        :turtle-data="results.data"
        :format="constructSerializationFormat"
      />

      <!-- ASK views -->
      <AskBadgeView
        v-else-if="queryType === 'ASK' && currentView === 'badge'"
        :result="results.data"
      />
      <JsonView v-else-if="queryType === 'ASK' && currentView === 'json'" :data="results.data" />

      <!-- Fallback for unknown query types -->
      <JsonView v-else :data="results" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { useQueryStore } from '@/stores/query'
import { VIEW_PREFERENCES_STORAGE_KEY } from '@/services/preferences/viewPreferences'
import type { QueryType } from '@/services/sparql/queryDetector'
import type { QueryResult } from '@/types/electron'
import TableIcon from './icons/TableIcon.vue'
import CodeIcon from './icons/CodeIcon.vue'
import SelectTableView from './SelectTableView.vue'
import ConstructEntityTableView from './ConstructEntityTableView.vue'
import RdfSerializationView from './RdfSerializationView.vue'
import AskBadgeView from './AskBadgeView.vue'
import JsonView from './JsonView.vue'

/**
 * Results are passed in rather than read from the active tab so the same view
 * can render inside the main window or a popped-out results window.
 */
const props = defineProps<{
  results: QueryResult
  queryType: QueryType | null
}>()

// View preferences (table vs JSON, etc.) stay global in the query store
const queryStore = useQueryStore()

// The main window and the popped-out results window share localStorage, so a
// view toggle in one is picked up by the other through the storage event.
function handleStorage(event: StorageEvent) {
  if (event.key === null || event.key === VIEW_PREFERENCES_STORAGE_KEY) {
    queryStore.reloadViewPreferences()
  }
}
onMounted(() => window.addEventListener('storage', handleStorage))
onUnmounted(() => window.removeEventListener('storage', handleStorage))

const queryType = computed(() => props.queryType)
const results = computed(() => props.results)

const currentView = computed(() => {
  if (queryType.value === 'SELECT') return queryStore.currentSelectView
  if (queryType.value === 'CONSTRUCT' || queryType.value === 'DESCRIBE')
    return queryStore.currentConstructView
  if (queryType.value === 'ASK') return queryStore.currentAskView
  return null
})

const isConstruct = computed(() => {
  return queryType.value === 'CONSTRUCT' || queryType.value === 'DESCRIBE'
})

/**
 * The current view narrowed to an RDF serialization format, or null when the
 * active CONSTRUCT/DESCRIBE view is the entity table rather than a serialization.
 */
const constructSerializationFormat = computed<'turtle' | 'ntriples' | 'nquads' | 'jsonld' | null>(
  () => {
    const view = currentView.value
    if (view === 'turtle' || view === 'ntriples' || view === 'nquads' || view === 'jsonld') {
      return view
    }
    return null
  }
)
</script>

<style scoped>
.results-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.view-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 12px;
  border-bottom: 1px solid var(--color-border);
  overflow-x: auto;
  flex-shrink: 0;
}

/* Segmented control */
.view-switch {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: var(--radius-md);
  background: var(--color-bg-subtle);
}

.view-button {
  display: flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 9px;
  background: transparent;
  color: var(--color-text-secondary);
  border: none;
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
  font-weight: 500;
  white-space: nowrap;
  transition:
    background-color var(--dur-fast) ease,
    color var(--dur-fast) ease,
    box-shadow var(--dur-fast) ease;
}

.view-button:hover {
  color: var(--color-text-primary);
}

.view-button.active {
  background: var(--color-bg-elevated);
  color: var(--color-text-primary);
  box-shadow: var(--shadow-sm);
}

.view-button svg {
  width: 13px;
  height: 13px;
}

.view-content {
  flex: 1;
  overflow: hidden;
  min-height: 0;
}
</style>
