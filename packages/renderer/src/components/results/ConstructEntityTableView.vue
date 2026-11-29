<template>
  <div class="construct-entity-table-view">
    <div v-if="isLoading" class="loading">
      <span>Parsing RDF data...</span>
    </div>
    <div v-else-if="error" class="error">
      <p>{{ error }}</p>
    </div>
    <div v-else-if="entities.length > 0" class="content-wrapper">
      <div class="metrics-header">
        <div class="metrics">
          <div class="metric">
            <span class="metric-value">{{ entities.length }}</span>
            <span class="metric-label">entit{{ entities.length !== 1 ? 'ies' : 'y' }}</span>
          </div>
          <div class="metric">
            <span class="metric-value">{{ totalTriples }}</span>
            <span class="metric-label">statement{{ totalTriples !== 1 ? 's' : '' }}</span>
          </div>
        </div>
        <div class="collapse-controls">
          <button
            class="control-button btn-secondary btn-sm"
            title="Expand all entities"
            @click="expandAll"
          >
            Expand All
          </button>
          <button
            class="control-button btn-secondary btn-sm"
            title="Collapse all entities"
            @click="collapseAll"
          >
            Collapse All
          </button>
        </div>
      </div>
      <div class="entities-container">
        <div v-for="(entity, index) in entities" :key="index" class="entity-card">
          <div class="entity-header" @click="toggleEntity(index)">
            <button
              class="collapse-button"
              :class="{ collapsed: collapsedEntities.has(index) }"
              :aria-expanded="!collapsedEntities.has(index)"
              aria-label="Toggle entity"
            >
              <AppIcon name="chevron-down" :size="14" />
            </button>
            <CellValue :value="entity.subject" :type="entity.subjectType" class="entity-subject" />
            <span class="triple-count"
              >{{ entity.triples.length }} triple{{ entity.triples.length !== 1 ? 's' : '' }}</span
            >
          </div>
          <table v-show="!collapsedEntities.has(index)" class="entity-table">
            <tbody>
              <tr v-for="(triple, tIndex) in entity.triples" :key="tIndex">
                <td class="predicate-cell">
                  <CellValue :value="triple.predicate" type="uri" />
                </td>
                <td class="object-cell">
                  <CellValue
                    :value="triple.object"
                    :type="triple.objectType"
                    :datatype="triple.datatype"
                    :language="triple.language"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
    <div v-else class="empty">No RDF triples found</div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { rdfProcessor, type EntityGroup } from '@/services/rdf/rdfProcessor'
import CellValue from './CellValue.vue'
import AppIcon from '@/components/ui/AppIcon.vue'

const props = defineProps<{
  turtleData: string
}>()

const isLoading = ref(false)
const entities = ref<EntityGroup[]>([])
const error = ref<string | null>(null)
const collapsedEntities = ref<Set<number>>(new Set())

const totalTriples = computed(() => {
  return entities.value.reduce((sum, entity) => sum + entity.triples.length, 0)
})

function toggleEntity(index: number) {
  if (collapsedEntities.value.has(index)) {
    collapsedEntities.value.delete(index)
  } else {
    collapsedEntities.value.add(index)
  }
  // Trigger reactivity by creating a new Set
  collapsedEntities.value = new Set(collapsedEntities.value)
}

function collapseAll() {
  collapsedEntities.value = new Set(entities.value.map((_, index) => index))
}

function expandAll() {
  collapsedEntities.value = new Set()
}

async function parseAndGroup() {
  if (!props.turtleData) {
    entities.value = []
    error.value = null
    return
  }

  isLoading.value = true
  error.value = null
  entities.value = []

  try {
    // Parse Turtle data
    const dataset = await rdfProcessor.parseTurtle(props.turtleData)

    // Group by entity
    entities.value = rdfProcessor.groupByEntity(dataset)
  } catch (err: any) {
    error.value = `Failed to parse RDF data: ${err.message}`
    console.error('RDF parsing error:', err)
  } finally {
    isLoading.value = false
  }
}

// Parse when component mounts or when data changes
onMounted(() => parseAndGroup())
watch(() => props.turtleData, parseAndGroup)
</script>

<style scoped>
.construct-entity-table-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.loading,
.error,
.empty {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  padding: 24px;
  color: var(--color-text-secondary);
  text-align: center;
}

.error {
  color: var(--color-error);
  user-select: text;
}

.content-wrapper {
  display: flex;
  flex-direction: column;
  flex: 1;
  overflow: hidden;
}

.metrics-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 12px 6px 14px;
  border-bottom: 1px solid var(--color-border);
  flex-shrink: 0;
}

/* Counts read as one line of running text: "12 entities · 40 statements" */
.metrics {
  display: flex;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.metric {
  display: flex;
  align-items: baseline;
  gap: 4px;
}

.metric + .metric::before {
  content: '·';
  margin: 0 8px;
  color: var(--color-text-tertiary);
}

.metric-value {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-primary);
}

.collapse-controls {
  display: flex;
  gap: 6px;
}

.entities-container {
  flex: 1;
  overflow: auto;
  padding: 12px 14px;
}

.entity-card {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  margin-bottom: 10px;
  overflow: hidden;
}

.entity-header {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px 6px 8px;
  background: var(--color-bg-subtle);
  font-weight: 600;
  cursor: pointer;
  user-select: none;
  transition: background-color var(--dur-fast) ease;
}

.entity-header:hover {
  background: var(--color-bg-hover);
}

.collapse-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--color-text-secondary);
  flex-shrink: 0;
  transition: transform var(--dur-base) var(--ease-out);
}

.collapse-button.collapsed {
  transform: rotate(-90deg);
}

.entity-subject {
  flex: 1;
  min-width: 0;
  font-size: var(--text-base);
}

.triple-count {
  font-size: var(--text-xs);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-tertiary);
  white-space: nowrap;
}

.entity-table {
  width: 100%;
  border-collapse: collapse;
  border-top: 1px solid var(--color-border);
  font-size: var(--text-base);
}

.entity-table td {
  padding: 6px 12px;
  border-bottom: 1px solid var(--color-border);
  vertical-align: top;
  line-height: 1.5;
}

.entity-table tr:last-child td {
  border-bottom: none;
}

.predicate-cell {
  width: 38%;
}

.entity-table tr {
  transition: background-color var(--dur-fast) ease;
}

.entity-table tr:hover {
  background: var(--color-bg-subtle);
}
</style>
