import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import { useAppShortcuts, closeTabWithConfirm } from '../useAppShortcuts'
import { useTabsStore } from '@/stores/tabs'
import { useSidebarStore } from '@/stores/sidebar'
import { useResultsPaneStore } from '@/stores/resultsPane'
import { useConnectionStore } from '@/stores/connection'
import { useToast } from '@/composables/useToast'

const originalPlatform = navigator.platform

function setPlatform(platform: string) {
  Object.defineProperty(navigator, 'platform', { value: platform, configurable: true })
}

function installLocalStorage() {
  const data = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => data.set(k, String(v)),
      removeItem: (k: string) => data.delete(k),
      clear: () => data.clear(),
      key: () => null,
      length: 0,
    },
    writable: true,
    configurable: true,
  })
}

let execute: ReturnType<typeof vi.fn>
let cancel: ReturnType<typeof vi.fn>
let menuListener: ((command: string) => void) | null
let removeMenu: ReturnType<typeof vi.fn>

function mountShortcuts() {
  const Comp = defineComponent({
    setup() {
      useAppShortcuts()
      return () => h('div')
    },
  })
  return mount(Comp, { attachTo: document.body })
}

/** Press a key on the focused element (or body), as the browser would. */
function press(
  init: KeyboardEventInit,
  target: EventTarget = document.activeElement ?? document.body
) {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}

function sendMenu(command: string) {
  if (!menuListener) throw new Error('menu listener not registered')
  menuListener(command)
}

const ctrl = (key: string, extra: KeyboardEventInit = {}) => ({ key, ctrlKey: true, ...extra })

describe('useAppShortcuts', () => {
  beforeEach(() => {
    installLocalStorage()
    setActivePinia(createPinia())
    setPlatform('Win32')
    execute = vi.fn()
    cancel = vi.fn().mockResolvedValue(true)
    menuListener = null
    removeMenu = vi.fn()
    ;(window as any).electronAPI = {
      query: { execute, cancel },
      menu: {
        onCommand: vi.fn((cb: (command: string) => void) => {
          menuListener = cb
          return removeMenu
        }),
      },
    }
    useConnectionStore().backends = [
      {
        id: 'b1',
        name: 'B',
        type: 'sparql-1.1',
        endpoint: 'http://x',
        authType: 'none',
        createdAt: 0,
        updatedAt: 0,
      },
    ]
  })

  afterEach(() => {
    setPlatform(originalPlatform)
    const toast = useToast()
    for (const t of [...toast.toasts.value]) toast.remove(t.id)
    vi.restoreAllMocks()
  })

  describe('tabs', () => {
    function threeTabs() {
      const tabs = useTabsStore()
      const ids = ['A', 'B', 'C'].map((name) => tabs.createTab({ name }))
      return { tabs, ids }
    }

    it('opens a tab with Ctrl/Cmd+T', () => {
      const w = mountShortcuts()
      press(ctrl('t'))
      expect(useTabsStore().tabs).toHaveLength(1)
      w.unmount()
    })

    it('closes the active tab with Ctrl/Cmd+W', () => {
      const { tabs } = threeTabs()
      const w = mountShortcuts()
      press(ctrl('w'))
      expect(tabs.tabs.map((t) => t.name)).toEqual(['A', 'B'])
      w.unmount()
    })

    it('cycles with Ctrl+Tab and Ctrl+Shift+Tab, wrapping at the ends', () => {
      const { tabs, ids } = threeTabs()
      const w = mountShortcuts()
      expect(tabs.activeTabId).toBe(ids[2])
      press(ctrl('Tab'))
      expect(tabs.activeTabId).toBe(ids[0])
      press(ctrl('Tab', { shiftKey: true }))
      expect(tabs.activeTabId).toBe(ids[2])
      press(ctrl('Tab', { shiftKey: true }))
      expect(tabs.activeTabId).toBe(ids[1])
      w.unmount()
    })

    it('does nothing to cycle with a single tab', () => {
      const tabs = useTabsStore()
      const only = tabs.createTab()
      const w = mountShortcuts()
      press(ctrl('Tab'))
      expect(tabs.activeTabId).toBe(only)
      w.unmount()
    })

    it('uses Cmd+Shift+] and [ on macOS only', () => {
      const { tabs, ids } = threeTabs()
      setPlatform('MacIntel')
      const mac = mountShortcuts()
      press({ key: '}', code: 'BracketRight', metaKey: true, shiftKey: true })
      expect(tabs.activeTabId).toBe(ids[0])
      press({ key: '{', code: 'BracketLeft', metaKey: true, shiftKey: true })
      expect(tabs.activeTabId).toBe(ids[2])
      mac.unmount()

      setPlatform('Win32')
      const win = mountShortcuts()
      const event = press({ key: '}', code: 'BracketRight', ctrlKey: true, shiftKey: true })
      expect(event.defaultPrevented).toBe(false)
      expect(tabs.activeTabId).toBe(ids[2])
      win.unmount()
    })

    it('jumps to tab N with Ctrl/Cmd+1..8 and to the last with 9', () => {
      const { tabs, ids } = threeTabs()
      const w = mountShortcuts()
      press(ctrl('1', { code: 'Digit1' }))
      expect(tabs.activeTabId).toBe(ids[0])
      press(ctrl('2', { code: 'Digit2' }))
      expect(tabs.activeTabId).toBe(ids[1])
      press(ctrl('8', { code: 'Digit8' }))
      expect(tabs.activeTabId).toBe(ids[1])
      press(ctrl('9', { code: 'Digit9' }))
      expect(tabs.activeTabId).toBe(ids[2])
      w.unmount()
    })
  })

  describe('sidebar', () => {
    it('toggles named panels and the drawer', () => {
      const sidebar = useSidebarStore()
      const w = mountShortcuts()
      press(ctrl(','))
      expect(sidebar.activePanel).toBe('settings')
      press(ctrl(','))
      expect(sidebar.activePanel).toBeNull()

      press(ctrl('C', { shiftKey: true }))
      expect(sidebar.activePanel).toBe('connection')
      press(ctrl('H', { shiftKey: true }))
      expect(sidebar.activePanel).toBe('history')

      press(ctrl('b'))
      expect(sidebar.activePanel).toBeNull()
      press(ctrl('b'))
      expect(sidebar.activePanel).toBe('history')
      w.unmount()
    })

    it('Ctrl/Cmd+I asks for the AI input, and closes the drawer from it', () => {
      const sidebar = useSidebarStore()
      const w = mountShortcuts()
      press(ctrl('i'))
      expect(sidebar.activePanel).toBe('ai')
      expect(sidebar.aiInputFocusRequested).toBe(true)

      const input = document.createElement('textarea')
      input.className = 'chat-textarea'
      document.body.appendChild(input)
      input.focus()
      press(ctrl('i'), input)
      expect(sidebar.activePanel).toBeNull()
      input.remove()
      w.unmount()
    })

    it('wins over handlers inside the page, such as Monaco', () => {
      const inner = vi.fn()
      const editor = document.createElement('div')
      editor.className = 'monaco-editor'
      editor.addEventListener('keydown', inner)
      document.body.appendChild(editor)
      const w = mountShortcuts()
      press(ctrl('i'), editor)
      expect(useSidebarStore().activePanel).toBe('ai')
      expect(inner).not.toHaveBeenCalled()
      editor.remove()
      w.unmount()
    })
  })

  describe('results pane', () => {
    it('toggles collapse with Ctrl/Cmd+J, but not while popped out', () => {
      const pane = useResultsPaneStore()
      const w = mountShortcuts()
      const before = pane.isCollapsed
      press(ctrl('j'))
      expect(pane.isCollapsed).toBe(!before)
      pane.setPoppedOut(true)
      press(ctrl('j'))
      expect(pane.isCollapsed).toBe(!before)
      w.unmount()
    })
  })

  describe('queries', () => {
    function queryTab() {
      const tabs = useTabsStore()
      tabs.createTab({ query: 'ASK {}', backendId: 'b1' })
      return tabs
    }

    it('runs with Ctrl/Cmd+Enter and re-expands collapsed results', async () => {
      queryTab()
      const pane = useResultsPaneStore()
      pane.setCollapsed(true)
      execute.mockResolvedValue({ queryType: 'ASK', data: { boolean: true } })
      const w = mountShortcuts()
      press(ctrl('Enter'))
      await flushPromises()
      expect(execute).toHaveBeenCalledWith('ASK {}', 'b1', expect.any(String))
      expect(pane.isCollapsed).toBe(false)
      w.unmount()
    })

    it('does not run from a settings tab', async () => {
      useTabsStore().createTab({ isSettings: true, settingsType: 'query' })
      const w = mountShortcuts()
      press(ctrl('Enter'))
      await flushPromises()
      expect(execute).not.toHaveBeenCalled()
      w.unmount()
    })

    it('cancels with Ctrl/Cmd+. and says so', async () => {
      const tabs = queryTab()
      execute.mockReturnValue(new Promise(() => {}))
      const w = mountShortcuts()
      press(ctrl('Enter'))
      expect(tabs.activeTab?.isExecuting).toBe(true)
      press(ctrl('.', { code: 'Period' }))
      expect(tabs.activeTab?.isExecuting).toBe(false)
      expect(cancel).toHaveBeenCalledTimes(1)
      expect(useToast().toasts.value.some((t) => t.message === 'Query cancelled')).toBe(true)

      // Nothing running: no second toast
      press(ctrl('.', { code: 'Period' }))
      expect(cancel).toHaveBeenCalledTimes(1)
      w.unmount()
    })

    it('cancels with Escape unless a field or dialog has focus', () => {
      const tabs = queryTab()
      execute.mockReturnValue(new Promise(() => {}))
      const w = mountShortcuts()

      // Idle: Escape is left alone
      expect(press({ key: 'Escape' }).defaultPrevented).toBe(false)

      press(ctrl('Enter'))
      const field = document.createElement('input')
      document.body.appendChild(field)
      press({ key: 'Escape' }, field)
      expect(tabs.activeTab?.isExecuting).toBe(true)

      // Already handled (Monaco closing its suggest widget)
      const handled = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      })
      handled.preventDefault()
      document.body.dispatchEvent(handled)
      expect(tabs.activeTab?.isExecuting).toBe(true)

      press({ key: 'Escape', shiftKey: true })
      expect(tabs.activeTab?.isExecuting).toBe(true)

      // The editor's own textarea is fine
      const editor = document.createElement('div')
      editor.className = 'monaco-editor'
      const editorInput = document.createElement('textarea')
      editor.appendChild(editorInput)
      document.body.appendChild(editor)
      press({ key: 'Escape' }, editorInput)
      expect(tabs.activeTab?.isExecuting).toBe(false)

      field.remove()
      editor.remove()
      w.unmount()
    })

    it('closing a tab aborts its running query', () => {
      const tabs = queryTab()
      execute.mockReturnValue(new Promise(() => {}))
      const w = mountShortcuts()
      press(ctrl('Enter'))
      press(ctrl('w'))
      expect(cancel).toHaveBeenCalledTimes(1)
      expect(tabs.tabs.every((t) => !t.isExecuting)).toBe(true)
      w.unmount()
    })
  })

  describe('menu commands', () => {
    it('runs known commands and ignores unknown ones', () => {
      const w = mountShortcuts()
      expect(menuListener).toBeTypeOf('function')
      sendMenu('showHistory')
      expect(useSidebarStore().activePanel).toBe('history')
      sendMenu('newTab')
      sendMenu('rm -rf')
      expect(useTabsStore().tabs).toHaveLength(0)
      w.unmount()
      expect(removeMenu).toHaveBeenCalledTimes(1)
    })

    it('routes the remaining menu commands', () => {
      const tabs = useTabsStore()
      const ids = ['A', 'B'].map((name) => tabs.createTab({ name }))
      const w = mountShortcuts()
      sendMenu('previousTab')
      expect(tabs.activeTabId).toBe(ids[0])
      sendMenu('nextTab')
      expect(tabs.activeTabId).toBe(ids[1])
      sendMenu('openSettings')
      sendMenu('showConnections')
      expect(useSidebarStore().activePanel).toBe('connection')
      sendMenu('toggleSidebar')
      expect(useSidebarStore().activePanel).toBeNull()
      sendMenu('focusAI')
      expect(useSidebarStore().activePanel).toBe('ai')
      const pane = useResultsPaneStore()
      const collapsed = pane.isCollapsed
      sendMenu('toggleResultsPane')
      expect(pane.isCollapsed).toBe(!collapsed)
      sendMenu('cancelQuery')
      sendMenu('runQuery')
      sendMenu('closeTab')
      expect(tabs.tabs.map((t) => t.name)).toEqual(['A'])
      w.unmount()
    })
  })

  describe('closeTabWithConfirm', () => {
    it('asks before closing a dirty tab', () => {
      const tabs = useTabsStore()
      const id = tabs.createTab({ name: 'Dirty', query: 'SELECT' })
      tabs.getTab(id)!.isDirty = true
      const confirmSpy = vi.fn(() => false)
      vi.stubGlobal('confirm', confirmSpy)
      expect(closeTabWithConfirm(id)).toBe(false)
      expect(tabs.tabs).toHaveLength(1)
      confirmSpy.mockReturnValue(true)
      expect(closeTabWithConfirm(id)).toBe(true)
      expect(confirmSpy).toHaveBeenCalledTimes(2)
      vi.unstubAllGlobals()
    })

    it('returns false for an unknown tab', () => {
      expect(closeTabWithConfirm('nope')).toBe(false)
    })
  })
})
