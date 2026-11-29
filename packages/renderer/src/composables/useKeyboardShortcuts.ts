import { onMounted, onUnmounted } from 'vue'

export interface KeyboardShortcut {
  /** `KeyboardEvent.key`, compared case-insensitively. Ignored when `code` is set. */
  key?: string
  /** `KeyboardEvent.code`, for keys whose `key` changes with Shift (digits, brackets, period). */
  code?: string
  /** Cmd on macOS, Ctrl elsewhere */
  ctrlOrCmd?: boolean
  /** The Control key itself on every platform (Ctrl+Tab) */
  ctrl?: boolean
  shift?: boolean
  alt?: boolean
  /** Only register on this platform */
  platform?: 'mac' | 'other'
  callback: () => void
}

export interface KeyboardShortcutOptions {
  /**
   * Listen in the capture phase and stop the event there, so the shortcut wins
   * over focused widgets such as Monaco, which binds some of the same keys.
   */
  capture?: boolean
}

export function isMacPlatform(): boolean {
  return navigator.platform.toUpperCase().indexOf('MAC') >= 0
}

export function matchesShortcut(
  event: KeyboardEvent,
  shortcut: KeyboardShortcut,
  isMac: boolean
): boolean {
  if (shortcut.platform === 'mac' && !isMac) return false
  if (shortcut.platform === 'other' && isMac) return false

  const primaryHeld = isMac ? event.metaKey : event.ctrlKey
  if (shortcut.ctrlOrCmd && !primaryHeld) return false
  if (shortcut.ctrl && !event.ctrlKey) return false
  // Cmd shortcuts never fire on Control alone, and Control shortcuts never with Cmd
  if (!shortcut.ctrlOrCmd && event.metaKey) return false
  if (!shortcut.ctrlOrCmd && !shortcut.ctrl && event.ctrlKey) return false
  if (event.shiftKey !== !!shortcut.shift || event.altKey !== !!shortcut.alt) return false

  if (shortcut.code) return event.code === shortcut.code
  return !!shortcut.key && event.key.toLowerCase() === shortcut.key.toLowerCase()
}

export function useKeyboardShortcuts(
  shortcuts: KeyboardShortcut[],
  options: KeyboardShortcutOptions = {}
) {
  const isMac = isMacPlatform()
  const capture = !!options.capture

  function handleKeydown(event: KeyboardEvent) {
    if (event.isComposing) return
    const shortcut = shortcuts.find((s) => matchesShortcut(event, s, isMac))
    if (!shortcut) return
    event.preventDefault()
    if (capture) event.stopPropagation()
    shortcut.callback()
  }

  onMounted(() => {
    window.addEventListener('keydown', handleKeydown, { capture })
  })

  onUnmounted(() => {
    window.removeEventListener('keydown', handleKeydown, { capture })
  })
}
