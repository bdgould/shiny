import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { QueryType } from '@/services/sparql/queryDetector'
import {
  getViewPreference,
  setViewPreference,
  type SelectView,
  type ConstructView,
  type AskView,
} from '@/services/preferences/viewPreferences'
import { useTabsStore } from './tabs'
import { useConnectionStore } from './connection'
import { useHistoryStore } from './history'

/**
 * Query store - now acts as a compatibility layer that proxies to the active tab
 *
 * This maintains backward compatibility with existing components while
 * delegating all state management to the tabs store.
 */
export const useQueryStore = defineStore('query', () => {
  const tabsStore = useTabsStore()

  // Computed properties that proxy to active tab
  const currentQuery = computed({
    get: () => tabsStore.activeTab?.query ?? '',
    set: (value: string) => {
      if (tabsStore.activeTab) {
        tabsStore.updateTabQuery(tabsStore.activeTab.id, value)
      }
    },
  })

  const results = computed(() => tabsStore.activeTab?.results ?? null)
  const error = computed(() => tabsStore.activeTab?.error ?? null)
  const isExecuting = computed(() => tabsStore.activeTab?.isExecuting ?? false)
  const queryType = computed(() => tabsStore.activeTab?.queryType ?? null)

  // Backend selection is now per-tab
  const selectedBackend = computed(() => {
    const backendId = tabsStore.activeTab?.backendId
    if (!backendId) return null

    // Get the backend from connection store
    const connectionStore = useConnectionStore()
    return connectionStore.backends.find((b: any) => b.id === backendId) || null
  })

  // View preferences remain global (not per-tab)
  const currentSelectView = ref<SelectView>(getViewPreference('select'))
  const currentConstructView = ref<ConstructView>(getViewPreference('construct'))
  const currentAskView = ref<AskView>(getViewPreference('ask'))

  // The request each tab is waiting on. A response whose request is no longer
  // current (cancelled, or superseded by a re-run) is dropped.
  const inFlight = new Map<string, string>()
  let requestSeq = 0

  function cancelRequest(requestId: string) {
    void window.electronAPI.query.cancel(requestId).catch(() => undefined)
  }

  async function executeQuery() {
    const activeTab = tabsStore.activeTab
    if (!activeTab) {
      console.error('No active tab')
      return
    }

    if (!activeTab.query.trim()) {
      tabsStore.setTabError(activeTab.id, 'Query cannot be empty')
      return
    }

    // Check if a backend is selected for this tab
    if (!activeTab.backendId) {
      tabsStore.setTabError(activeTab.id, 'No backend selected. Please select a backend.')
      return
    }

    const connectionStore = useConnectionStore()
    const historyStore = useHistoryStore()
    const backend = connectionStore.backends.find((b: any) => b.id === activeTab.backendId)
    const backendName = backend?.name || 'Unknown'

    const tabId = activeTab.id
    const superseded = inFlight.get(tabId)
    if (superseded) cancelRequest(superseded)
    const requestId = `q${Date.now().toString(36)}-${++requestSeq}`
    inFlight.set(tabId, requestId)
    const isCurrent = () => inFlight.get(tabId) === requestId

    tabsStore.setTabExecuting(tabId, true)
    const startTime = Date.now()
    const executedQuery = activeTab.query

    try {
      // Use the Electron API to execute the query with selected backend
      const response = await window.electronAPI.query.execute(
        executedQuery,
        activeTab.backendId,
        requestId
      )
      if (!isCurrent()) return
      const duration = Date.now() - startTime

      tabsStore.setTabResults(
        activeTab.id,
        response,
        response.queryType as QueryType,
        executedQuery
      )

      // Calculate result count from the SPARQL JSON payload in response.data.
      // CONSTRUCT/DESCRIBE return Turtle text rather than a countable structure, so
      // they stay null - the history UI omits the count when it is null.
      let resultCount: number | null = null
      if (response.queryType === 'SELECT') {
        resultCount = response.data?.results?.bindings?.length ?? null
      } else if (response.queryType === 'ASK') {
        resultCount = 1
      }

      // Add to history
      historyStore.addEntry({
        query: activeTab.query,
        backendId: activeTab.backendId,
        backendName,
        executedAt: Date.now(),
        duration,
        resultCount,
        queryType: response.queryType as QueryType,
        success: true,
        error: null,
      })
    } catch (err: any) {
      if (!isCurrent()) return
      const errorMessage = err.message || 'Failed to execute query'
      const duration = Date.now() - startTime

      tabsStore.setTabError(activeTab.id, errorMessage)
      console.error('Query execution error:', err)

      // Add failed query to history
      historyStore.addEntry({
        query: activeTab.query,
        backendId: activeTab.backendId,
        backendName,
        executedAt: Date.now(),
        duration,
        resultCount: null,
        queryType: null,
        success: false,
        error: errorMessage,
      })
    } finally {
      if (isCurrent()) {
        inFlight.delete(tabId)
        tabsStore.setTabExecuting(tabId, false)
      }
    }
  }

  /**
   * Stop waiting for a tab's running query and abort its request. The tab
   * keeps whatever it showed before the run. Returns false if nothing was running.
   */
  function cancelQuery(tabId: string | null = tabsStore.activeTabId): boolean {
    if (!tabId) return false
    const requestId = inFlight.get(tabId)
    if (!requestId) return false
    inFlight.delete(tabId)
    tabsStore.setTabExecuting(tabId, false)
    cancelRequest(requestId)
    return true
  }

  function setQuery(query: string) {
    if (tabsStore.activeTab) {
      tabsStore.updateTabQuery(tabsStore.activeTab.id, query)
    }
  }

  function setSelectView(view: SelectView) {
    currentSelectView.value = view
    setViewPreference('select', view)
  }

  function setConstructView(view: ConstructView) {
    currentConstructView.value = view
    setViewPreference('construct', view)
  }

  function setAskView(view: AskView) {
    currentAskView.value = view
    setViewPreference('ask', view)
  }

  /**
   * Re-read view preferences from localStorage. The popped-out results window
   * shares the same storage, so a toggle there shows up here via the
   * `storage` event and vice versa.
   */
  function reloadViewPreferences() {
    currentSelectView.value = getViewPreference('select')
    currentConstructView.value = getViewPreference('construct')
    currentAskView.value = getViewPreference('ask')
  }

  return {
    currentQuery,
    results,
    error,
    isExecuting,
    queryType,
    currentSelectView,
    currentConstructView,
    currentAskView,
    selectedBackend,
    executeQuery,
    cancelQuery,
    setQuery,
    setSelectView,
    setConstructView,
    setAskView,
    reloadViewPreferences,
  }
})
