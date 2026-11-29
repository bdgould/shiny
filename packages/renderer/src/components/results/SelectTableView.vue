<template>
  <div class="select-table-view">
    <div class="table-container">
      <table class="results-table">
        <thead>
          <tr>
            <th v-for="variable in columns" :key="variable">{{ variable }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, index) in rows" :key="index">
            <td v-for="variable in columns" :key="variable">
              <CellValue
                v-if="row[variable]"
                :value="row[variable].value"
                :type="row[variable].type"
                :datatype="row[variable].datatype"
                :language="row[variable]['xml:lang']"
              />
              <span v-else class="empty">-</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="table-footer">
      <span>{{ rows.length }} row{{ rows.length !== 1 ? 's' : '' }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import CellValue from './CellValue.vue'

const props = defineProps<{
  results: {
    head: {
      vars: string[]
    }
    results: {
      bindings: Record<string, any>[]
    }
  }
}>()

const columns = computed(() => props.results.head.vars)
const rows = computed(() => props.results.results.bindings)
</script>

<style scoped>
.select-table-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.table-container {
  flex: 1;
  overflow: auto;
}

.results-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: var(--text-base);
}

.results-table th {
  position: sticky;
  top: 0;
  z-index: 10;
  padding: 7px 14px;
  background: var(--color-bg-main);
  border-bottom: 1px solid var(--color-border-strong);
  text-align: left;
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-secondary);
  white-space: nowrap;
}

.results-table th::before {
  content: '?';
  color: var(--color-text-tertiary);
}

.results-table td {
  padding: 6px 14px;
  border-bottom: 1px solid var(--color-border);
  vertical-align: top;
  line-height: 1.5;
}

.results-table tbody tr {
  transition: background-color var(--dur-fast) ease;
}

.results-table tbody tr:hover {
  background: var(--color-bg-subtle);
}

.table-footer {
  padding: 5px 14px;
  background: var(--color-bg-header);
  border-top: 1px solid var(--color-border);
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
  color: var(--color-text-secondary);
  text-align: right;
  flex-shrink: 0;
}

.empty {
  color: var(--color-text-tertiary);
}
</style>
