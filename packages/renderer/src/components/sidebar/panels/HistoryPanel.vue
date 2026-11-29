<template>
  <div class="history-panel">
    <div class="history-header panel-header">
      <h2>Query History</h2>
      <button
        v-if="historyStore.entries.length > 0"
        class="clear-button btn-ghost btn-sm"
        title="Clear all history"
        @click="handleClearHistory"
      >
        Clear All
      </button>
    </div>

    <div v-if="historyStore.entries.length === 0" class="empty-state placeholder">
      <HistoryIcon class="placeholder-icon" />
      <p class="placeholder-title">No query history yet</p>
      <p class="hint placeholder-hint">Execute queries to see them appear here</p>
    </div>

    <TransitionGroup v-else name="list" tag="div" class="history-list">
      <div
        v-for="entry in historyStore.sortedEntries"
        :key="entry.id"
        class="history-entry"
        :class="{ error: !entry.success }"
        @click="handleEntryClick(entry)"
      >
        <div class="entry-header">
          <div class="entry-status">
            <span v-if="entry.success" class="status-icon success" title="Success">
              <AppIcon name="check-circle" :size="14" />
            </span>
            <span v-else class="status-icon error" title="Failed">
              <AppIcon name="x-circle" :size="14" />
            </span>
            <span v-if="entry.queryType" class="query-type badge">{{ entry.queryType }}</span>
            <span v-else class="query-type badge error unknown">FAILED</span>
            <span class="entry-time">{{ formatTimestamp(entry.executedAt) }}</span>
          </div>
          <button
            class="delete-button btn-icon"
            title="Delete entry"
            aria-label="Delete entry"
            @click.stop="handleDeleteEntry(entry.id)"
          >
            <AppIcon name="close" :size="12" />
          </button>
        </div>

        <div class="entry-query">
          <code>{{ truncateQuery(entry.query) }}</code>
        </div>

        <div class="entry-details">
          <div class="detail">
            <span class="value">{{ entry.backendName }}</span>
          </div>
          <div v-if="entry.duration !== null" class="detail">
            <span class="value tabular">{{ formatDuration(entry.duration) }}</span>
          </div>
          <div v-if="entry.success && entry.resultCount !== null" class="detail">
            <span class="value tabular">{{ entry.resultCount }}</span>
            <span class="label">result{{ entry.resultCount === 1 ? '' : 's' }}</span>
          </div>
          <div v-if="!entry.success && entry.error" class="detail error-detail">
            <span class="value error-text">{{ truncateError(entry.error) }}</span>
          </div>
        </div>
      </div>
    </TransitionGroup>
  </div>
</template>

<script setup lang="ts">
import AppIcon from '@/components/ui/AppIcon.vue'
import HistoryIcon from '@/components/sidebar/icons/HistoryIcon.vue'
import { useHistoryStore } from '@/stores/history'
import { useTabsStore } from '@/stores/tabs'
import type { QueryHistoryEntry } from '@/stores/history'

const historyStore = useHistoryStore()
const tabsStore = useTabsStore()

// Restore history on component mount
historyStore.restoreFromLocalStorage()

function handleClearHistory() {
  if (confirm('Are you sure you want to clear all query history?')) {
    historyStore.clearHistory()
  }
}

function handleDeleteEntry(id: string) {
  historyStore.deleteEntry(id)
}

function handleEntryClick(entry: QueryHistoryEntry) {
  // Create a new tab with the query from history
  tabsStore.createTab({
    query: entry.query,
    backendId: entry.backendId,
  })
}

function truncateQuery(query: string, maxLength: number = 100): string {
  const cleaned = query.trim().replace(/\s+/g, ' ')
  if (cleaned.length <= maxLength) return cleaned
  return cleaned.substring(0, maxLength) + '...'
}

function truncateError(error: string, maxLength: number = 80): string {
  if (error.length <= maxLength) return error
  return error.substring(0, maxLength) + '...'
}

function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffMins = Math.floor(diffMs / 60000)
  const diffHours = Math.floor(diffMs / 3600000)
  const diffDays = Math.floor(diffMs / 86400000)

  if (diffMins < 1) return 'Just now'
  if (diffMins < 60) return `${diffMins}m ago`
  if (diffHours < 24) return `${diffHours}h ago`
  if (diffDays < 7) return `${diffDays}d ago`

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`
  if (ms < 60000) return `${(ms / 1000).toFixed(2)}s`
  const minutes = Math.floor(ms / 60000)
  const seconds = ((ms % 60000) / 1000).toFixed(0)
  return `${minutes}m ${seconds}s`
}
</script>

<style scoped>
.history-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.history-list {
  position: relative;
  flex: 1;
  overflow-y: auto;
  padding: 10px;
}

.history-entry {
  margin-bottom: 8px;
  padding: 8px 8px 9px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-main);
  cursor: pointer;
  transition:
    border-color var(--dur-fast) ease,
    box-shadow var(--dur-base) ease;
}

.history-entry:hover {
  border-color: var(--color-border-strong);
  box-shadow: var(--shadow-sm);
}

.history-entry.error {
  border-color: var(--color-error-border);
}

.entry-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.entry-status {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.status-icon {
  display: flex;
}

.status-icon.success {
  color: var(--color-success);
}

.status-icon.error {
  color: var(--color-error);
}

.entry-time {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.delete-button {
  width: 20px;
  height: 20px;
  opacity: 0;
}

.history-entry:hover .delete-button,
.delete-button:focus-visible {
  opacity: 1;
}

.delete-button:hover:not(:disabled) {
  background: var(--color-error-alpha);
  color: var(--color-error);
}

.entry-query {
  margin-bottom: 6px;
  padding: 5px 8px;
  background: var(--color-bg-subtle);
  border-radius: var(--radius-sm);
  font-size: var(--text-xs);
  overflow: hidden;
}

.entry-query code {
  display: block;
  color: var(--color-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Backend, duration and count read as one line of metadata */
.entry-details {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 0;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.detail {
  display: flex;
  gap: 3px;
  min-width: 0;
}

.detail + .detail:not(.error-detail)::before {
  content: '·';
  margin: 0 6px;
  color: var(--color-text-tertiary);
}

.detail .value {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.error-detail {
  flex-basis: 100%;
}

.error-detail .value.error-text {
  color: var(--color-error);
  font-family: var(--font-mono);
  white-space: normal;
  word-break: break-word;
  user-select: text;
}
</style>
