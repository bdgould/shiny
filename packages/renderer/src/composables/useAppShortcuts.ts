import { onMounted, onUnmounted } from 'vue'
import { useTabsStore } from '@/stores/tabs'
import { useQueryStore } from '@/stores/query'
import { useSidebarStore } from '@/stores/sidebar'
import { useResultsPaneStore } from '@/stores/resultsPane'
import { useToast } from '@/composables/useToast'
import { useKeyboardShortcuts, type KeyboardShortcut } from '@/composables/useKeyboardShortcuts'

/** Commands the main window runs from a shortcut or from the native menu (menu:command). */
export type AppCommand =
  | 'newTab'
  | 'closeTab'
  | 'nextTab'
  | 'previousTab'
  | 'openSettings'
  | 'toggleSidebar'
  | 'showConnections'
  | 'showHistory'
  | 'focusAI'
  | 'toggleResultsPane'
  | 'runQuery'
  | 'cancelQuery'

/**
 * Close a tab, asking first when it has unsaved changes.
 * Returns true if the tab was closed.
 */
export function closeTabWithConfirm(tabId: string): boolean {
  const tabsStore = useTabsStore()
  const tab = tabsStore.getTab(tabId)
  if (!tab) return false

  if (tab.isDirty) {
    const confirmed = confirm(`"${tab.name}" has unsaved changes. Do you want to close it anyway?`)
    if (!confirmed) return false
  }

  // Abort its running query rather than leave the request open
  useQueryStore().cancelQuery(tabId)
  return tabsStore.closeTab(tabId)
}

export function useAppCommands() {
  const tabsStore = useTabsStore()
  const queryStore = useQueryStore()
  const sidebarStore = useSidebarStore()
  const resultsPane = useResultsPaneStore()
  const { info } = useToast()

  function cycleTab(step: 1 | -1) {
    const { tabs, activeTabId } = tabsStore
    if (tabs.length < 2) return
    const index = tabs.findIndex((t) => t.id === activeTabId)
    const next = tabs[(index + step + tabs.length) % tabs.length]
    tabsStore.setActiveTab(next.id)
  }

  /** Cmd/Ctrl+1..8 pick that tab; 9 always picks the last one, as in browsers. */
  function goToTab(position: number) {
    const { tabs } = tabsStore
    const tab = position === 9 ? tabs.at(-1) : tabs[position - 1]
    if (tab) tabsStore.setActiveTab(tab.id)
  }

  function isAIInputFocused(): boolean {
    return document.activeElement?.classList.contains('chat-textarea') ?? false
  }

  async function runQuery() {
    if (!tabsStore.activeTab || tabsStore.activeTab.isSettings) return
    await queryStore.executeQuery()
    if (!resultsPane.isPoppedOut && resultsPane.isCollapsed) resultsPane.setCollapsed(false)
  }

  function run(command: AppCommand): void {
    switch (command) {
      case 'newTab':
        tabsStore.createTab()
        break
      case 'closeTab':
        if (tabsStore.activeTabId) closeTabWithConfirm(tabsStore.activeTabId)
        break
      case 'nextTab':
        cycleTab(1)
        break
      case 'previousTab':
        cycleTab(-1)
        break
      case 'openSettings':
        sidebarStore.togglePanel('settings')
        break
      case 'toggleSidebar':
        sidebarStore.toggleDrawer()
        break
      case 'showConnections':
        sidebarStore.togglePanel('connection')
        break
      case 'showHistory':
        sidebarStore.togglePanel('history')
        break
      case 'focusAI':
        // A second press from the chat input closes the drawer again
        if (sidebarStore.activePanel === 'ai' && isAIInputFocused()) sidebarStore.closeDrawer()
        else sidebarStore.requestAIInputFocus()
        break
      case 'toggleResultsPane':
        if (!resultsPane.isPoppedOut) resultsPane.toggleCollapsed()
        break
      case 'runQuery':
        void runQuery()
        break
      case 'cancelQuery':
        if (queryStore.cancelQuery()) info('Query cancelled', 2500)
        break
    }
  }

  return { run, goToTab }
}

const MENU_COMMANDS: ReadonlySet<string> = new Set<AppCommand>([
  'openSettings',
  'closeTab',
  'nextTab',
  'previousTab',
  'toggleSidebar',
  'showConnections',
  'showHistory',
  'focusAI',
  'toggleResultsPane',
  'runQuery',
  'cancelQuery',
])

/** Escape cancels a running query unless something else (a dialog, a text field) wants it. */
function shouldEscapeCancel(event: KeyboardEvent): boolean {
  if (event.key !== 'Escape' || event.defaultPrevented) return false
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false
  const target = event.target as HTMLElement | null
  if (!target || target.closest?.('.monaco-editor')) return true
  return !target.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')
}

/**
 * The main window's keyboard shortcuts. They listen in the capture phase so
 * they also work while Monaco has focus (it binds Cmd+I, for one), and they
 * share their commands with the native menu.
 */
export function useAppShortcuts() {
  const queryStore = useQueryStore()
  const { run, goToTab } = useAppCommands()
  const on = (command: AppCommand) => () => run(command)

  const shortcuts: KeyboardShortcut[] = [
    { key: 'Enter', ctrlOrCmd: true, callback: on('runQuery') },
    { code: 'Period', ctrlOrCmd: true, callback: on('cancelQuery') },
    { key: 't', ctrlOrCmd: true, callback: on('newTab') },
    { key: 'w', ctrlOrCmd: true, callback: on('closeTab') },
    { key: 'Tab', ctrl: true, callback: on('nextTab') },
    { key: 'Tab', ctrl: true, shift: true, callback: on('previousTab') },
    // Windows and Linux keep Ctrl+Shift+[ ] for Monaco's fold and unfold
    {
      code: 'BracketRight',
      ctrlOrCmd: true,
      shift: true,
      platform: 'mac',
      callback: on('nextTab'),
    },
    {
      code: 'BracketLeft',
      ctrlOrCmd: true,
      shift: true,
      platform: 'mac',
      callback: on('previousTab'),
    },
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n): KeyboardShortcut => ({
      code: `Digit${n}`,
      ctrlOrCmd: true,
      callback: () => goToTab(n),
    })),
    { key: ',', ctrlOrCmd: true, callback: on('openSettings') },
    { key: 'b', ctrlOrCmd: true, callback: on('toggleSidebar') },
    { key: 'c', ctrlOrCmd: true, shift: true, callback: on('showConnections') },
    { key: 'h', ctrlOrCmd: true, shift: true, callback: on('showHistory') },
    { key: 'i', ctrlOrCmd: true, callback: on('focusAI') },
    { key: 'j', ctrlOrCmd: true, callback: on('toggleResultsPane') },
  ]

  useKeyboardShortcuts(shortcuts, { capture: true })

  // Bubble phase, so Monaco's widgets and dialogs get Escape first
  function handleEscape(event: KeyboardEvent) {
    if (!queryStore.isExecuting || !shouldEscapeCancel(event)) return
    event.preventDefault()
    run('cancelQuery')
  }

  let removeMenuListener: (() => void) | null = null
  onMounted(() => {
    window.addEventListener('keydown', handleEscape)
    removeMenuListener = window.electronAPI.menu.onCommand((command) => {
      if (MENU_COMMANDS.has(command)) run(command as AppCommand)
    })
  })

  onUnmounted(() => {
    window.removeEventListener('keydown', handleEscape)
    removeMenuListener?.()
  })

  return { run }
}
