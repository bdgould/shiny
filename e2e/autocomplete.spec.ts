import { test, expect, type Page } from '@playwright/test'
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { launchApp, type LaunchedApp } from './app'

// Autocomplete is driven by the ontology cache in IndexedDB. These tests seed a
// small cache and check what the real Monaco editor inserts, because the edits
// (replace range, added PREFIX line) only exist once Monaco applies them.
const BACKEND_ID = '3f2b8c1e-0000-4000-8000-0000000ac001'
const HR = 'http://example.org/hr#'

let shiny: LaunchedApp
let seedDir: string

async function seedOntologyCache(window: Page) {
  await window.evaluate(
    async ({ backendId, ns }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('shiny-ontology-cache', 1)
        request.onupgradeneeded = () => {
          // Mirrors ontologyCacheService, in case the app has not opened the database yet
          const created = request.result
          created.createObjectStore('metadata', { keyPath: 'backendId' })
          for (const name of ['classes', 'properties', 'individuals']) {
            created
              .createObjectStore(name, { keyPath: ['backendId', 'iri'] })
              .createIndex('backendId', 'backendId', { unique: false })
          }
          created
            .createObjectStore('namespaces', { keyPath: ['backendId', 'prefix'] })
            .createIndex('backendId', 'backendId', { unique: false })
        }
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const el = (localName: string, label: string) => ({
        backendId,
        iri: ns + localName,
        namespace: ns,
        localName,
        label,
      })
      const tx = db.transaction(
        ['metadata', 'classes', 'properties', 'individuals', 'namespaces'],
        'readwrite'
      )
      tx.objectStore('metadata').put({
        backendId,
        lastUpdated: Date.now(),
        ttl: 86_400_000,
        version: 1,
        stats: {
          classCount: 1,
          propertyCount: 1,
          individualCount: 1,
          totalCount: 3,
          namespaceCount: 1,
        },
      })
      tx.objectStore('classes').put({ ...el('Person', 'Person'), type: 'class' })
      tx.objectStore('properties').put({
        ...el('firstName', 'given name'),
        type: 'property',
        propertyType: 'datatype',
        domain: [],
        range: [],
      })
      tx.objectStore('individuals').put({
        ...el('alice', 'Alice Smith'),
        type: 'individual',
        classes: [],
      })
      tx.objectStore('namespaces').put({ backendId, prefix: 'ns1', uri: ns })
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
      db.close()
    },
    { backendId: BACKEND_ID, ns: HR }
  )
}

/**
 * The editor's text, one trimmed line per row. Indentation and auto-closed
 * brackets are Monaco's business, not what is under test.
 */
async function editorText(window: Page): Promise<string> {
  const lines = await window.locator('.monaco-editor .view-line').allInnerTexts()
  return lines
    .map((line) => line.replace(/\u00a0/g, ' ').trim())
    .filter((line) => line !== '}')
    .join('\n')
}

const suggestions = (window: Page) => window.locator('.suggest-widget.visible .monaco-list-row')

test.beforeAll(async () => {
  seedDir = mkdtempSync(join(tmpdir(), 'shiny-e2e-seed-'))
  const config = join(seedDir, 'shiny-config.json')
  writeFileSync(
    config,
    JSON.stringify({
      backends: [
        {
          id: BACKEND_ID,
          name: 'HR graph',
          type: 'sparql-1.1',
          endpoint: 'http://127.0.0.1:9/sparql',
          authType: 'none',
          createdAt: 0,
          updatedAt: 0,
        },
      ],
      credentials: {},
      selectedBackendId: BACKEND_ID,
      schemaVersion: 1,
    })
  )
  shiny = await launchApp({ seedFiles: { 'shiny-config.json': config } })
  await seedOntologyCache(shiny.window)
})

test.afterAll(async () => {
  await shiny?.close()
  if (seedDir) rmSync(seedDir, { recursive: true, force: true })
})

test('completes a cached class by name and declares its prefix', async () => {
  const { window } = shiny
  const editor = window.locator('.monaco-editor').first()
  await expect(editor).toBeVisible()
  await window.locator('.backend-select').selectOption({ label: 'HR graph' })
  await editor.click()
  await window.keyboard.insertText('SELECT * WHERE {\n  ?s a ')
  await window.keyboard.type('Per')

  await expect(suggestions(window).first()).toContainText('hr:Person')
  await window.keyboard.press('Enter')

  await expect
    .poll(() => editorText(window))
    .toBe(`PREFIX hr: <${HR}>\n\nSELECT * WHERE {\n?s a hr:Person`)
})

test('completes after a prefix without doubling it, and does not redeclare', async () => {
  const { window } = shiny
  await window.keyboard.type(' ;\n')
  await window.keyboard.type('hr:')
  // The colon alone lists the namespace, properties first in predicate position
  await expect(suggestions(window).first()).toContainText('hr:firstName')
  await window.keyboard.type('fir')
  await expect(suggestions(window).first()).toContainText('hr:firstName')
  await window.keyboard.press('Enter')

  // Monaco paints on the next frame, so wait for the accepted text to appear
  await expect.poll(() => editorText(window)).toMatch(/hr:firstName$/)
  const text = await editorText(window)
  expect(text).not.toContain('hr:hr:')
  expect(text.match(/PREFIX hr:/g)).toHaveLength(1)
})

test('completes a full IRI from its opening bracket', async () => {
  const { window } = shiny
  await window.keyboard.type(' <http://example.org/hr#ali')
  await expect(suggestions(window).first()).toContainText(`<${HR}alice>`)
  await window.keyboard.press('Enter')

  await expect.poll(() => editorText(window)).toMatch(new RegExp(`hr:firstName <${HR}alice>$`))
})

test('offers cache namespaces when declaring a prefix', async () => {
  const { window } = shiny
  await window.locator('.tab-new').click()
  await window.locator('.backend-select').selectOption({ label: 'HR graph' })
  await window.locator('.monaco-editor').first().click()
  await window.keyboard.type('PREFIX h')
  await expect(suggestions(window).first()).toContainText('hr:')
  await window.keyboard.press('Enter')
  await expect.poll(() => editorText(window)).toBe(`PREFIX hr: <${HR}>`)
})

test('starts without renderer errors', async () => {
  expect(shiny.errors).toEqual([])
})
