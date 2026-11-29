<template>
  <div class="results-window">
    <header class="results-window-header">
      <div class="results-window-title">
        <h3>Results</h3>
        <span v-if="state.tabName" class="tab-name">{{ state.tabName }}</span>
        <Transition name="fade">
          <span v-if="state.isExecuting" class="run-status tabular">Running {{ elapsed }}</span>
        </Transition>
      </div>
      <div class="results-actions">
        <button
          class="btn-icon"
          title="Save results…"
          aria-label="Save results"
          :disabled="!canSaveResults()"
          @click="requestSave"
        >
          <AppIcon name="download" :size="15" />
        </button>
        <button
          class="btn-icon"
          title="Copy results…"
          aria-label="Copy results"
          :disabled="!canSaveResults()"
          @click="requestCopy"
        >
          <AppIcon name="copy" :size="15" />
        </button>
        <button class="btn-secondary btn-sm btn-pop-in" title="Pop back in" @click="popIn">
          Pop back in
        </button>
      </div>
    </header>
    <ResultsBody
      :is-executing="state.isExecuting"
      :error="state.error"
      :results="state.results"
      :query-type="queryType"
      empty-hint="Execute a query in the main window."
    />
    <FormatSelectorDialog
      :formats="pickerFormats"
      :open="isPickerOpen"
      :title="pickerTitle"
      @select="selectFormat"
      @close="closePicker"
    />
    <ToastContainer />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, watch } from 'vue'
import ResultsBody from './components/results/ResultsBody.vue'
import AppIcon from './components/ui/AppIcon.vue'
import FormatSelectorDialog from './components/dialogs/FormatSelectorDialog.vue'
import ToastContainer from './components/ui/ToastContainer.vue'
import { useResultsExport } from './composables/useResultsExport'
import { useKeyboardShortcuts } from './composables/useKeyboardShortcuts'
import { useElapsedTime } from './composables/useElapsedTime'
import type { QueryType } from './services/sparql/queryDetector'
import type { ResultsWindowState } from './types/electron'

/**
 * Root of the popped-out results window. It never touches the tabs store or
 * the tabs session in localStorage; everything it shows arrives as snapshots
 * published by the main window.
 */
const api = window.electronAPI.resultsWindow

const state = reactive<ResultsWindowState>({
  tabName: '',
  queryType: null,
  results: null,
  error: null,
  isExecuting: false,
})

const queryType = computed(() => state.queryType as QueryType | null)
const elapsed = useElapsedTime(computed(() => state.isExecuting))

const {
  canSaveResults,
  requestSave,
  requestCopy,
  selectFormat,
  closePicker,
  pickerFormats,
  isPickerOpen,
  pickerTitle,
} = useResultsExport(() => ({
  name: state.tabName,
  results: state.results,
  queryType: queryType.value,
}))

function popIn() {
  void api.close()
}

// Cmd/Ctrl+Enter re-runs the active query in the main window
useKeyboardShortcuts([{ key: 'Enter', ctrlOrCmd: true, callback: () => void api.execute() }])

watch(
  () => state.tabName,
  (name) => {
    document.title = name ? `Results: ${name}` : 'Results'
  },
  { immediate: true }
)

let removeState: (() => void) | null = null
let removeSaveResults: (() => void) | null = null

onMounted(() => {
  removeState = api.onState((next) => Object.assign(state, next))
  removeSaveResults = window.electronAPI.menu.onSaveResults(() => void requestSave())
  // Ask the main window for the current snapshot
  void api.ready()
})

onUnmounted(() => {
  removeState?.()
  removeSaveResults?.()
})
</script>

<style scoped>
.results-window {
  display: flex;
  flex-direction: column;
  height: 100vh;
  width: 100vw;
  overflow: hidden;
  background: var(--color-bg-main);
}

.results-window-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  height: 40px;
  padding: 0 10px 0 14px;
  background: var(--color-bg-header);
  border-bottom: 1px solid var(--color-border);
  flex-shrink: 0;
}

.results-window-title {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}

.results-window-title h3 {
  margin: 0;
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--color-text-primary);
}

.tab-name {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.run-status {
  font-size: var(--text-sm);
  color: var(--color-primary-text);
  white-space: nowrap;
}

.results-actions {
  display: flex;
  gap: 2px;
  align-items: center;
}

.btn-pop-in {
  margin-left: 6px;
}
</style>
