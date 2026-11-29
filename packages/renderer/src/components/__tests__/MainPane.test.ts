import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import MainPane from '../layout/MainPane.vue'
import TabBar from '../tabs/TabBar.vue'
import { useTabsStore } from '@/stores/tabs'
import { useConnectionStore } from '@/stores/connection'
import { useResultsPaneStore } from '@/stores/resultsPane'
import { useResultsExport } from '@/composables/useResultsExport'
import type { BackendConfig } from '@/types/backends'

vi.mock('@/components/editor/MonacoSparqlEditor.vue', () => ({
  default: { name: 'MonacoSparqlEditor', template: '<div class="monaco-stub" />' },
}))

const stubs = {
  QuerySettingsView: { template: '<div class="stub-query-settings" />' },
  PrefixManagementSettingsView: { template: '<div class="stub-prefix-settings" />' },
  SparqlFormattingSettingsView: { template: '<div class="stub-formatting-settings" />' },
  CacheSettingsView: { template: '<div class="stub-cache-settings" />' },
  AISettingsView: { template: '<div class="stub-ai-settings" />' },
  ResultsView: { template: '<div class="stub-results-view" />' },
}

const backends: BackendConfig[] = [
  {
    id: 'b1',
    name: 'DBpedia',
    type: 'sparql-1.1',
    endpoint: 'https://dbpedia.org/sparql',
    authType: 'none',
    createdAt: 0,
    updatedAt: 0,
  },
]

let wrapper: VueWrapper
let execute: ReturnType<typeof vi.fn>

function mountPane() {
  wrapper = mount(MainPane, { global: { stubs } })
  return wrapper
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  execute = vi.fn()
  window.electronAPI.query.execute = execute as never
  const rw = window.electronAPI.resultsWindow as unknown as Record<string, ReturnType<typeof vi.fn>>
  for (const fn of Object.values(rw)) fn.mockClear()
  rw.open.mockResolvedValue(true)
  rw.close.mockResolvedValue(undefined)
  rw.isOpen.mockResolvedValue(false)
  rw.publish.mockResolvedValue(true)
  for (const name of ['onState', 'onClosed', 'onReady', 'onExecute']) {
    rw[name].mockImplementation(() => () => {})
  }
  useConnectionStore().backends = backends
})

afterEach(() => {
  wrapper?.unmount()
})

describe('MainPane', () => {
  it('renders the tab bar, editor and backend selector for a query tab', () => {
    useTabsStore().createTab()
    const w = mountPane()
    expect(w.findComponent(TabBar).exists()).toBe(true)
    expect(w.find('.monaco-stub').exists()).toBe(true)
    const options = w.findAll('.backend-select option')
    expect(options.map((o) => o.text())).toEqual(['Select backend...', 'DBpedia'])
    expect(w.find('.editor-controls .btn-primary').attributes('disabled')).toBeDefined()
    expect(w.find('.empty').text()).toContain('No results yet')
    expect(w.find('.shortcut-hint').text()).toMatch(/⌘↩|Ctrl\+↵/)
  })

  it('selecting a backend sets it on the active tab and enables Execute', async () => {
    const tabs = useTabsStore()
    tabs.createTab()
    const w = mountPane()
    await w.find('.backend-select').setValue('b1')
    expect(tabs.activeTab?.backendId).toBe('b1')
    expect(w.find('.editor-controls .btn-primary').attributes('disabled')).toBeUndefined()
  })

  it('executes the query and renders results', async () => {
    const tabs = useTabsStore()
    tabs.createTab({ query: 'SELECT * WHERE { ?s ?p ?o }', backendId: 'b1' })
    execute.mockResolvedValue({
      queryType: 'SELECT',
      data: { head: { vars: [] }, results: { bindings: [] } },
    })
    const w = mountPane()
    await w.find('.editor-controls .btn-primary').trigger('click')
    await flushPromises()
    expect(execute).toHaveBeenCalledWith('SELECT * WHERE { ?s ?p ?o }', 'b1', expect.any(String))
    expect(w.find('.stub-results-view').exists()).toBe(true)
  })

  it('shows query errors and the executing state', async () => {
    const tabs = useTabsStore()
    const id = tabs.createTab({ query: 'SELECT', backendId: 'b1' })
    const w = mountPane()
    tabs.setTabExecuting(id, true)
    await w.vm.$nextTick()
    expect(w.find('.loading').text()).toBe('Executing query...')
    tabs.setTabExecuting(id, false)
    tabs.setTabError(id, 'Parse error at line 1')
    await w.vm.$nextTick()
    expect(w.find('.error').text()).toBe('Parse error at line 1')
  })

  it('offers Cancel only while a query runs, and cancelling keeps the previous view', async () => {
    const tabs = useTabsStore()
    tabs.createTab({ query: 'ASK {}', backendId: 'b1' })
    let resolve!: (value: unknown) => void
    execute.mockReturnValue(new Promise((r) => (resolve = r)))
    const w = mountPane()
    expect(w.find('.btn-cancel').exists()).toBe(false)

    await w.find('.btn-execute').trigger('click')
    await flushPromises()
    expect(w.find('.btn-cancel').exists()).toBe(true)

    await w.find('.btn-cancel').trigger('click')
    await flushPromises()
    expect(window.electronAPI.query.cancel).toHaveBeenCalledWith(execute.mock.calls[0][2])
    expect(tabs.activeTab?.isExecuting).toBe(false)

    // The late response is dropped
    resolve({ queryType: 'ASK', data: { head: {}, boolean: true } })
    await flushPromises()
    expect(tabs.activeTab?.results).toBeNull()
  })

  it('collapses and expands the results panel, persisting the state', async () => {
    useTabsStore().createTab()
    const w = mountPane()
    await w.find('button[title="Collapse results"]').trigger('click')
    expect(w.find('.editor-section').attributes('style')).toContain('calc(100% - 32px)')
    expect(useResultsPaneStore().isCollapsed).toBe(true)
    expect(localStorage.getItem('shiny:results:collapsed')).toBe('true')
    await w.find('button[title="Expand results"]').trigger('click')
    expect(w.find('.results-section').exists()).toBe(true)
  })

  it('restores the persisted results height', () => {
    localStorage.setItem('shiny:results:height', '450')
    useTabsStore().createTab()
    const w = mountPane()
    expect(w.find('.results-section').attributes('style')).toContain('height: 450px')
    expect(w.find('.editor-section').attributes('style')).toContain('calc(100% - 450px - 6px)')
  })

  it('pops results out and shows the placeholder bar until the window closes', async () => {
    const tabs = useTabsStore()
    const id = tabs.createTab()
    tabs.setTabResults(id, { data: { head: {}, boolean: true }, queryType: 'ASK' }, 'ASK')
    const rw = window.electronAPI.resultsWindow
    let closedCb: (() => void) | null = null
    ;(rw.onClosed as ReturnType<typeof vi.fn>).mockImplementation((cb: () => void) => {
      closedCb = cb
      return () => {}
    })
    const w = mountPane()

    await w.find('button[title="Pop out results"]').trigger('click')
    await flushPromises()
    expect(rw.open).toHaveBeenCalledTimes(1)
    expect(useResultsPaneStore().isPoppedOut).toBe(true)
    expect(w.find('.results-section').exists()).toBe(false)
    expect(w.find('.resizer').exists()).toBe(false)
    expect(w.find('.results-popped-out').exists()).toBe(true)
    expect(w.find('.editor-section').attributes('style')).toContain('calc(100% - 32px)')
    expect(rw.publish).toHaveBeenCalledWith(
      expect.objectContaining({ tabName: 'Untitled-1', queryType: 'ASK' })
    )

    // The OS closed the window: the pane comes back
    closedCb!()
    await w.vm.$nextTick()
    expect(w.find('.results-popped-out').exists()).toBe(false)
    expect(w.find('.results-section').exists()).toBe(true)
  })

  it('pops results back in from the placeholder bar', async () => {
    useTabsStore().createTab()
    useResultsPaneStore().setPoppedOut(true)
    const w = mountPane()
    expect(w.find('.results-popped-out').exists()).toBe(true)
    await w.find('.results-popped-out .btn-pop-in').trigger('click')
    await flushPromises()
    expect(window.electronAPI.resultsWindow.close).toHaveBeenCalledTimes(1)
    expect(useResultsPaneStore().isPoppedOut).toBe(false)
    expect(w.find('.results-section').exists()).toBe(true)
  })

  it('offers Copy next to Save and opens the picker in copy mode', async () => {
    const tabs = useTabsStore()
    const id = tabs.createTab()
    const w = mountPane()
    expect(w.find('button[title="Copy results…"]').attributes('disabled')).toBeDefined()
    tabs.setTabResults(id, { data: { head: { vars: [] }, results: { bindings: [] } } }, 'SELECT')
    await w.vm.$nextTick()
    await w.find('button[title="Copy results…"]').trigger('click')
    const exportFlow = useResultsExport()
    expect(exportFlow.isPickerOpen.value).toBe(true)
    expect(exportFlow.pickerTitle.value).toBe('Copy results as')
    exportFlow.closePicker()
  })

  it('disables Save until there are results, then opens the format picker', async () => {
    const tabs = useTabsStore()
    const id = tabs.createTab()
    const w = mountPane()
    const save = w.find('button[title="Save results…"]')
    expect(save.attributes('disabled')).toBeDefined()

    tabs.setTabResults(id, { data: { head: { vars: [] }, results: { bindings: [] } } }, 'SELECT')
    await w.vm.$nextTick()
    expect(w.find('button[title="Save results…"]').attributes('disabled')).toBeUndefined()
    await w.find('button[title="Save results…"]').trigger('click')
    const exportFlow = useResultsExport()
    expect(exportFlow.isPickerOpen.value).toBe(true)
    expect(exportFlow.pickerFormats.value.map((f) => f.value)).toEqual([
      'csv',
      'tsv',
      'json',
      'xml',
      'markdown',
    ])
    expect(exportFlow.pickerTitle.value).toBe('Save results as')
    exportFlow.closePicker()
  })

  it('resizes the results panel by dragging, with a 100px minimum', async () => {
    useTabsStore().createTab()
    const w = mountPane()
    await w.find('.resizer').trigger('mousedown', { clientY: 500 })
    expect(w.find('.resizer').classes()).toContain('resizing')
    document.dispatchEvent(new MouseEvent('mousemove', { clientY: 400 }))
    await w.vm.$nextTick()
    expect(w.find('.results-section').attributes('style')).toContain('height: 400px')
    expect(localStorage.getItem('shiny:results:height')).toBe('400')
    document.dispatchEvent(new MouseEvent('mousemove', { clientY: 1000 }))
    await w.vm.$nextTick()
    expect(w.find('.results-section').attributes('style')).toContain('height: 100px')
    document.dispatchEvent(new MouseEvent('mouseup'))
    await w.vm.$nextTick()
    expect(w.find('.resizer').classes()).not.toContain('resizing')
    document.dispatchEvent(new MouseEvent('mousemove', { clientY: 0 }))
    await w.vm.$nextTick()
    expect(w.find('.results-section').attributes('style')).toContain('height: 100px')
  })

  it.each([
    ['query', 'stub-query-settings'],
    ['prefix', 'stub-prefix-settings'],
    ['sparql-formatting', 'stub-formatting-settings'],
    ['cache', 'stub-cache-settings'],
    ['ai', 'stub-ai-settings'],
  ] as const)('renders the %s settings view for settings tabs', (settingsType, cls) => {
    useTabsStore().createTab({ isSettings: true, settingsType })
    const w = mountPane()
    expect(w.find(`.${cls}`).exists()).toBe(true)
    expect(w.find('.monaco-stub').exists()).toBe(false)
    expect(w.find('.results-section').exists()).toBe(false)
    expect(w.find('.editor-section').attributes('style')).toContain('height: 100%')
  })
})
