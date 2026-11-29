import { test, expect } from '@playwright/test'
import { createServer, type Server } from 'http'
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { launchApp, type LaunchedApp } from './app'

// Cmd on macOS, Ctrl elsewhere
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control'

// A SPARQL endpoint that never answers, so a query stays running until it is
// cancelled. It records when the client drops the connection.
let aborted = 0
let received = 0

let shiny: LaunchedApp
let server: Server
let seedDir: string

test.beforeAll(async () => {
  server = createServer((req, res) => {
    received += 1
    req.on('close', () => {
      if (!res.writableEnded) aborted += 1
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0

  const backendId = '3f2b8c1e-0000-4000-8000-00000000e2e7'
  seedDir = mkdtempSync(join(tmpdir(), 'shiny-e2e-seed-'))
  const config = join(seedDir, 'shiny-config.json')
  writeFileSync(
    config,
    JSON.stringify({
      backends: [
        {
          id: backendId,
          name: 'Slow endpoint',
          type: 'sparql-1.1',
          endpoint: `http://127.0.0.1:${port}/sparql`,
          authType: 'none',
          createdAt: 0,
          updatedAt: 0,
        },
      ],
      credentials: {},
      selectedBackendId: backendId,
      schemaVersion: 1,
    })
  )
  shiny = await launchApp({ seedFiles: { 'shiny-config.json': config } })

  // An AI endpoint is configured so the chat input is enabled and can take focus
  await shiny.window.evaluate(() => {
    localStorage.setItem(
      'shiny:settings:ai',
      JSON.stringify({ endpoint: 'http://localhost:9/v1', model: 'm', apiKey: 'k' })
    )
  })
  await shiny.window.reload()
  await shiny.window.waitForLoadState('domcontentloaded')
})

test.afterAll(async () => {
  await shiny?.close()
  await new Promise<void>((resolve) => server?.close(() => resolve()))
  if (seedDir) rmSync(seedDir, { recursive: true, force: true })
})

test('sidebar panels open and close by name, and Cmd/Ctrl+I beats the editor', async () => {
  const { window } = shiny
  const drawer = window.locator('.sidebar-drawer')
  const editor = window.locator('.monaco-editor').first()
  await expect(editor).toBeVisible()

  await window.keyboard.press(`${MOD}+Shift+H`)
  await expect(drawer.getByRole('heading', { name: 'Query History' })).toBeVisible()
  await window.keyboard.press(`${MOD}+Shift+H`)
  await expect(drawer).toHaveCount(0)

  await window.keyboard.press(`${MOD}+,`)
  await expect(drawer.getByRole('heading', { name: 'Settings' })).toBeVisible()

  // Cmd/Ctrl+B closes the drawer and reopens it where it was
  await window.keyboard.press(`${MOD}+B`)
  await expect(drawer).toHaveCount(0)
  await window.keyboard.press(`${MOD}+B`)
  await expect(drawer.getByRole('heading', { name: 'Settings' })).toBeVisible()

  // Monaco binds Cmd/Ctrl+I to suggestions; the app shortcut must win
  await editor.click()
  await window.keyboard.press(`${MOD}+I`)
  await expect(drawer.getByRole('heading', { name: 'AI Assistant' })).toBeVisible()
  await expect(window.locator('.chat-textarea')).toBeFocused()
  await expect(window.locator('.suggest-widget.visible')).toHaveCount(0)

  // Pressed again from the chat input, it closes the drawer
  await window.keyboard.press(`${MOD}+I`)
  await expect(drawer).toHaveCount(0)
})

test('tabs open, cycle, jump and close from the keyboard', async () => {
  const { window } = shiny
  const tabs = window.locator('.tab-bar .tab')
  const active = window.locator('.tab-bar .tab.active .tab-name')
  const start = await tabs.count()

  await window.keyboard.press(`${MOD}+T`)
  await window.keyboard.press(`${MOD}+T`)
  await expect(tabs).toHaveCount(start + 2)
  const names = await window.locator('.tab-bar .tab-name').allTextContents()

  await window.keyboard.press(`${MOD}+1`)
  await expect(active).toHaveText(names[0])
  await window.keyboard.press('Control+Shift+Tab')
  await expect(active).toHaveText(names.at(-1) as string)
  await window.keyboard.press('Control+Tab')
  await expect(active).toHaveText(names[0])
  await window.keyboard.press(`${MOD}+9`)
  await expect(active).toHaveText(names.at(-1) as string)

  await window.keyboard.press(`${MOD}+W`)
  await expect(tabs).toHaveCount(start + 1)
  // Still the main window: Cmd/Ctrl+W closed a tab, not the window
  expect(window.isClosed()).toBe(false)
})

test('Cmd/Ctrl+J collapses and restores the results pane', async () => {
  const { window } = shiny
  await expect(window.locator('.results-section')).toBeVisible()
  await window.keyboard.press(`${MOD}+J`)
  await expect(window.locator('.results-collapsed')).toBeVisible()
  await window.keyboard.press(`${MOD}+J`)
  await expect(window.locator('.results-section')).toBeVisible()
})

test('a running query cancels with Cmd/Ctrl+. and the request is aborted', async () => {
  const { window } = shiny
  const editor = window.locator('.monaco-editor').first()
  await editor.click()
  await window.keyboard.insertText('SELECT * WHERE { ?s ?p ?o }')
  await window.locator('.backend-select').selectOption({ label: 'Slow endpoint' })

  await window.keyboard.press(`${MOD}+Enter`)
  const cancel = window.locator('.editor-controls .btn-cancel')
  await expect(cancel).toBeVisible()
  await expect(window.locator('.run-status')).toBeVisible()
  await expect.poll(() => received).toBe(1)

  await window.keyboard.press(`${MOD}+.`)
  await expect(cancel).toHaveCount(0)
  await expect(window.locator('.run-status')).toHaveCount(0)
  await expect(window.locator('.toast-container')).toContainText('Query cancelled')
  // The main process dropped the HTTP request rather than leaving it open
  await expect.poll(() => aborted).toBe(1)

  // The Cancel button does the same
  await window.locator('.editor-controls .btn-execute').click()
  await expect(cancel).toBeVisible()
  await expect.poll(() => received).toBe(2)
  await cancel.click()
  await expect(cancel).toHaveCount(0)
  await expect.poll(() => aborted).toBe(2)
})

test('starts without renderer errors', async () => {
  expect(shiny.errors).toEqual([])
})
