<template>
  <div class="results-body">
    <Transition name="fade">
      <div v-if="isExecuting" class="progress-line"></div>
    </Transition>
    <div class="results-content">
      <div v-if="isExecuting" class="loading" role="status">
        <div class="loading-caption">Executing query...</div>
        <div class="skeleton-table" aria-hidden="true">
          <div v-for="row in SKELETON_ROWS" :key="row" class="skeleton-row">
            <span
              v-for="(width, column) in SKELETON_WIDTHS[row % SKELETON_WIDTHS.length]"
              :key="column"
              class="skeleton"
              :style="{ width }"
            ></span>
          </div>
        </div>
      </div>
      <div v-else-if="error" class="error-state">
        <AppIcon name="x-circle" :size="18" />
        <div class="error-detail">
          <div class="error-title">Query failed</div>
          <pre class="error">{{ error }}</pre>
        </div>
      </div>
      <div v-else-if="results" class="results" :class="{ 'results-fresh': isFresh }">
        <ResultsView :results="results" :query-type="queryType" />
      </div>
      <div v-else class="empty placeholder">
        <AppIcon name="play" :size="22" class="placeholder-icon" />
        <span class="placeholder-title">No results yet</span>
        <span class="placeholder-hint">{{ emptyHint }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import type { QueryType } from '@/services/sparql/queryDetector'
import type { QueryResult } from '@/types/electron'
import ResultsView from './ResultsView.vue'
import AppIcon from '@/components/ui/AppIcon.vue'

/**
 * The body of a results pane: running, failed, populated or empty.
 * Shared by the docked pane and the popped-out results window.
 */
const props = defineProps<{
  isExecuting: boolean
  error: string | null
  results: QueryResult | null
  queryType: QueryType | null
  emptyHint: string
}>()

// Rows animate in only for a result set that has just arrived, never when the
// pane is re-shown or the view is switched back to the table.
const FRESH_WINDOW_MS = 600
const isFresh = ref(false)
let freshTimer: ReturnType<typeof setTimeout> | null = null

watch(
  () => props.isExecuting,
  (isExecuting, wasExecuting) => {
    if (freshTimer !== null) clearTimeout(freshTimer)
    isFresh.value = wasExecuting === true && !isExecuting
    if (isFresh.value) {
      freshTimer = setTimeout(() => {
        isFresh.value = false
      }, FRESH_WINDOW_MS)
    }
  }
)

onUnmounted(() => {
  if (freshTimer !== null) clearTimeout(freshTimer)
})

const SKELETON_ROWS = 7
// Column widths per row, varied so the placeholder reads as data rather than stripes
const SKELETON_WIDTHS = [
  ['38%', '22%', '30%'],
  ['30%', '26%', '18%'],
  ['42%', '18%', '34%'],
  ['26%', '24%', '24%'],
]
</script>

<style scoped>
.results-body {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--color-bg-main);
}

/* Each state scrolls itself, so an entrance can never flash a pane scrollbar */
.results-content {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.results {
  height: 100%;
}

.loading {
  height: 100%;
  overflow: hidden;
  animation: fade-in var(--dur-fast) ease both;
}

.loading-caption {
  padding: 10px 16px 6px;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.skeleton-row {
  display: flex;
  gap: 4%;
  padding: 9px 16px;
  border-bottom: 1px solid var(--color-border);
}

.skeleton-row .skeleton {
  height: 10px;
}

/* Rows fade toward the bottom: the amount of data is not known yet */
.skeleton-table {
  mask-image: linear-gradient(to bottom, black 30%, transparent 95%);
}

.error-state {
  max-height: calc(100% - 32px);
  overflow: auto;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin: 16px;
  padding: 12px 14px;
  border: 1px solid var(--color-error-border);
  border-radius: var(--radius-md);
  background: var(--color-error-alpha);
  color: var(--color-error);
}

.error-detail {
  flex: 1;
  min-width: 0;
}

.error-title {
  margin-bottom: 4px;
  font-size: var(--text-base);
  font-weight: 600;
}

.error {
  margin: 0;
  font-size: var(--text-sm);
  line-height: 1.5;
  color: var(--color-text-primary);
  white-space: pre-wrap;
  word-break: break-word;
  user-select: text;
}
</style>
