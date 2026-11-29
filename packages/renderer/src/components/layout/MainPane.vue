<template>
  <main class="main-pane">
    <div
      class="editor-section"
      :class="{ resizing: isResizing }"
      :style="{ height: isSettingsTab ? '100%' : editorHeight }"
    >
      <TabBar />

      <!-- Settings view for settings tabs -->
      <template v-if="isSettingsTab">
        <QuerySettingsView v-if="tabsStore.activeTab?.settingsType === 'query'" />
        <PrefixManagementSettingsView v-else-if="tabsStore.activeTab?.settingsType === 'prefix'" />
        <SparqlFormattingSettingsView
          v-else-if="tabsStore.activeTab?.settingsType === 'sparql-formatting'"
        />
        <CacheSettingsView v-else-if="tabsStore.activeTab?.settingsType === 'cache'" />
        <AISettingsView v-else-if="tabsStore.activeTab?.settingsType === 'ai'" />
      </template>

      <!-- Query editor for regular tabs -->
      <template v-else>
        <div class="editor-controls">
          <select v-model="activeTabBackend" class="backend-select" @change="handleBackendChange">
            <option :value="null" disabled>Select backend...</option>
            <option
              v-for="backend in connectionStore.backends"
              :key="backend.id"
              :value="backend.id"
            >
              {{ backend.name }}
            </option>
          </select>
          <button
            class="btn-primary btn-execute"
            :class="{ running: queryStore.isExecuting }"
            :disabled="!activeTabBackend"
            @click="executeQuery"
          >
            <span v-if="queryStore.isExecuting" class="spinner"></span>
            <AppIcon v-else name="play" :size="12" class="execute-glyph" />
            <span>Execute</span>
            <span class="shortcut-hint">{{ shortcutHint }}</span>
          </button>
          <Transition name="fade">
            <button
              v-if="queryStore.isExecuting"
              class="btn-secondary btn-cancel"
              title="Cancel the running query"
              @click="cancelQuery"
            >
              <AppIcon name="close" :size="12" />
              <span>Cancel</span>
              <span class="shortcut-hint">{{ cancelHint }}</span>
            </button>
          </Transition>
        </div>
        <MonacoSparqlEditor />
      </template>
    </div>

    <!-- Results section - only show for query tabs, not settings tabs -->
    <template v-if="!isSettingsTab">
      <!-- Popped out: results live in their own window; closing it brings them back here -->
      <div v-if="isPoppedOut" class="results-popped-out">
        <AppIcon name="pop-out" :size="13" />
        <span>Results are open in a separate window</span>
        <button class="btn-link btn-pop-in" title="Pop results back in" @click="popIn">
          Pop back in
        </button>
      </div>

      <div
        v-else-if="!isResultsCollapsed"
        class="resizer"
        :class="{ resizing: isResizing }"
        @mousedown="startResize"
      >
        <div class="resizer-line"></div>
      </div>

      <div v-if="!isPoppedOut && isResultsCollapsed" class="results-collapsed">
        <button class="btn-expand" title="Expand results" @click="toggleResultsCollapse">
          <AppIcon name="chevron-up" :size="14" />
          <span>Results</span>
          <span v-if="queryStore.isExecuting" class="spinner"></span>
        </button>
      </div>

      <!-- While collapsing, the pane stays mounted and is covered as the split closes -->
      <Transition name="pane" :duration="{ enter: 0, leave: PANE_LEAVE_MS }">
        <div
          v-if="!isPoppedOut && !isResultsCollapsed"
          class="results-section"
          :style="{ height: resultsHeight }"
        >
          <div class="results-header">
            <div class="results-title">
              <h3>Results</h3>
              <Transition name="fade">
                <span v-if="queryStore.isExecuting" class="run-status tabular">
                  Running {{ elapsed }}
                </span>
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
              <button
                class="btn-icon"
                title="Pop out results"
                aria-label="Pop out results"
                @click="popOut"
              >
                <AppIcon name="pop-out" :size="15" />
              </button>
              <button
                class="btn-icon"
                title="Collapse results"
                aria-label="Collapse results"
                @click="toggleResultsCollapse"
              >
                <AppIcon name="chevron-down" :size="16" />
              </button>
            </div>
          </div>
          <ResultsBody
            :is-executing="queryStore.isExecuting"
            :error="queryStore.error"
            :results="queryStore.results"
            :query-type="queryStore.queryType"
            empty-hint="Write a query and click Execute."
          />
        </div>
      </Transition>
    </template>
  </main>
</template>

<script setup lang="ts">
import { ref, computed, onUnmounted } from 'vue'
import { useQueryStore } from '@/stores/query'
import { useTabsStore } from '@/stores/tabs'
import { useConnectionStore } from '@/stores/connection'
import { useResultsPaneStore } from '@/stores/resultsPane'
import { isMacPlatform } from '@/composables/useKeyboardShortcuts'
import { useAppCommands } from '@/composables/useAppShortcuts'
import { useResultsExport } from '@/composables/useResultsExport'
import { useResultsWindowSync } from '@/composables/useResultsWindowSync'
import { useElapsedTime } from '@/composables/useElapsedTime'
import TabBar from '@/components/tabs/TabBar.vue'
import MonacoSparqlEditor from '@/components/editor/MonacoSparqlEditor.vue'
import ResultsBody from '@/components/results/ResultsBody.vue'
import AppIcon from '@/components/ui/AppIcon.vue'
import QuerySettingsView from '@/components/settings/QuerySettingsView.vue'
import AISettingsView from '@/components/settings/AISettingsView.vue'
import CacheSettingsView from '@/components/settings/CacheSettingsView.vue'
import SparqlFormattingSettingsView from '@/components/settings/SparqlFormattingSettingsView.vue'
import PrefixManagementSettingsView from '@/components/settings/PrefixManagementSettingsView.vue'

const queryStore = useQueryStore()
const tabsStore = useTabsStore()
const connectionStore = useConnectionStore()
const resultsPane = useResultsPaneStore()
const { canSaveResults, requestSave, requestCopy } = useResultsExport()
const resultsWindow = useResultsWindowSync()
// Matches --dur-layout: how long the leaving pane is kept while the split closes
const PANE_LEAVE_MS = 260
const isPoppedOut = computed(() => resultsPane.isPoppedOut)
const elapsed = useElapsedTime(computed(() => queryStore.isExecuting))

function popOut() {
  void resultsWindow.popOut()
}

function popIn() {
  void resultsWindow.popIn()
}

// Check if current tab is a settings tab
const isSettingsTab = computed(() => tabsStore.activeTab?.isSettings ?? false)

// Per-tab backend selection
const activeTabBackend = computed({
  get: () => tabsStore.activeTab?.backendId ?? null,
  set: (backendId: string | null) => {
    if (tabsStore.activeTab) {
      tabsStore.setTabBackend(tabsStore.activeTab.id, backendId)
    }
  },
})

function handleBackendChange() {
  // Backend is now per-tab, stored in tabs store
  // No need for additional persistence
}

// Cmd/Ctrl+Enter and Cmd/Ctrl+. are registered with the other app shortcuts (useAppShortcuts)
const isMac = isMacPlatform()
const shortcutHint = isMac ? '⌘↩' : 'Ctrl+↵'
const cancelHint = isMac ? '⌘.' : 'Ctrl+.'
const appCommands = useAppCommands()

function cancelQuery() {
  appCommands.run('cancelQuery')
}

// Results panel state lives in the resultsPane store so it persists and can be
// shared with the popped-out results window
const isResultsCollapsed = computed(() => resultsPane.isCollapsed)
const isResizing = ref(false)

const editorHeight = computed(() => {
  if (isResultsCollapsed.value || isPoppedOut.value) {
    return 'calc(100% - 32px)' // Full height minus collapsed / popped-out bar
  }
  return `calc(100% - ${resultsPane.heightPx}px - 6px)` // 6px for resizer
})

const resultsHeight = computed(() => `${resultsPane.heightPx}px`)

function toggleResultsCollapse() {
  resultsPane.toggleCollapsed()
}

// Resize functionality
let startY = 0
let startHeight = 0

function startResize(event: MouseEvent) {
  isResizing.value = true
  startY = event.clientY
  startHeight = resultsPane.heightPx

  document.addEventListener('mousemove', handleResize)
  document.addEventListener('mouseup', stopResize)
  event.preventDefault()
}

function handleResize(event: MouseEvent) {
  if (!isResizing.value) return

  const deltaY = startY - event.clientY // Inverted because we're dragging up/down
  // The store enforces the minimum; there is no maximum so it can fill the window
  resultsPane.setHeight(startHeight + deltaY)
}

function stopResize() {
  isResizing.value = false
  document.removeEventListener('mousemove', handleResize)
  document.removeEventListener('mouseup', stopResize)
}

async function executeQuery() {
  await queryStore.executeQuery()
  // Auto-expand results when query executes
  if (resultsPane.isCollapsed) {
    resultsPane.setCollapsed(false)
  }
}

// Cleanup on unmount
onUnmounted(() => {
  document.removeEventListener('mousemove', handleResize)
  document.removeEventListener('mouseup', stopResize)
  resultsWindow.dispose()
})
</script>

<style scoped>
.main-pane {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
  background: var(--color-bg-main);
}

/* The split animates when results collapse, expand or pop out, never while dragging */
.editor-section {
  display: flex;
  flex-direction: column;
  min-height: 200px;
  flex-shrink: 0;
  overflow: hidden;
  transition: height var(--dur-layout) var(--ease-out);
}

.editor-section.resizing {
  transition: none;
}

.results-section {
  display: flex;
  flex-direction: column;
  min-height: 100px;
  overflow: hidden;
  flex-shrink: 0;
}

/* Toolbar above the editor */
.editor-controls {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 6px 12px;
  background: var(--color-bg-main);
  border-bottom: 1px solid var(--color-border);
  flex-shrink: 0;
}

.backend-select {
  height: var(--control-md);
  min-width: 180px;
  max-width: 320px;
  padding: 0 8px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  background: var(--color-bg-input);
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  transition:
    border-color var(--dur-fast) ease,
    box-shadow var(--dur-fast) ease;
}

.backend-select:hover {
  border-color: var(--color-text-tertiary);
}

.backend-select:focus {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 3px var(--color-primary-alpha);
}

.btn-execute {
  height: var(--control-md);
  padding: 0 10px 0 9px;
  font-size: var(--text-sm);
}

.btn-execute .spinner {
  width: 12px;
  height: 12px;
}

.execute-glyph {
  fill: currentColor;
}

.btn-cancel {
  height: var(--control-md);
  padding: 0 10px 0 8px;
  font-size: var(--text-sm);
}

.shortcut-hint {
  margin-left: 2px;
  font-size: var(--text-xs);
  font-weight: 400;
  opacity: 0.75;
}

/* Divider between editor and results: a hairline with a generous grab area */
.resizer {
  position: relative;
  height: 6px;
  flex-shrink: 0;
  cursor: ns-resize;
  background: var(--color-bg-header);
  border-top: 1px solid var(--color-border);
}

.resizer-line {
  position: absolute;
  top: -2px;
  left: 0;
  right: 0;
  height: 3px;
  background: var(--color-primary);
  opacity: 0;
  transition: opacity var(--dur-fast) ease;
}

.resizer:hover .resizer-line {
  opacity: 1;
  transition-delay: 120ms;
}

.resizer.resizing .resizer-line {
  opacity: 1;
}

.results-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  height: 34px;
  padding: 0 8px 0 14px;
  background: var(--color-bg-header);
  border-bottom: 1px solid var(--color-border);
  flex-shrink: 0;
}

.results-title {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}

.results-header h3 {
  margin: 0;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}

.run-status {
  font-size: var(--text-sm);
  color: var(--color-primary-text);
}

.results-actions {
  display: flex;
  gap: 2px;
  align-items: center;
}

/* Collapsing pane: no longer interactive while the split covers it */
.pane-leave-active {
  pointer-events: none;
}

.results-collapsed,
.resizer {
  animation: fade-in var(--dur-base) ease both;
}

/* Collapsed and popped-out bars */
.results-popped-out,
.results-collapsed {
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: var(--color-bg-header);
  border-top: 1px solid var(--color-border);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  flex-shrink: 0;
}

.btn-expand {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  height: 100%;
  background: transparent;
  color: var(--color-text-secondary);
  border: none;
  font-size: var(--text-sm);
  font-weight: 500;
  transition:
    background-color var(--dur-fast) ease,
    color var(--dur-fast) ease;
}

.btn-expand:hover {
  background: var(--color-bg-hover);
  color: var(--color-text-primary);
}

.btn-expand .spinner {
  width: 11px;
  height: 11px;
  color: var(--color-primary-text);
}
</style>
