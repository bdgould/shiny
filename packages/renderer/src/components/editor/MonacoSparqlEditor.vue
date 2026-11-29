<template>
  <div ref="editorContainer" class="monaco-editor-container"></div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch } from 'vue'
// Import the editor core and editor features only. The package root also
// registers every built-in language and bundles their web workers (~11 MB),
// none of which this SPARQL-only editor uses.
import 'monaco-editor/features/register.all'
import * as monaco from 'monaco-editor/editor/editor.api'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import { useQueryStore } from '@/stores/query'
import { useTabsStore } from '@/stores/tabs'
import {
  getCacheSettings,
  getPrefixSettings,
  getSparqlFormattingSettings,
} from '@/services/preferences/appSettings'
import { ontologyCacheService } from '@/services/cache/ontologyCacheService'
import {
  complete,
  type Suggestion,
  type SuggestionKind,
} from '@/services/sparql/completion/complete'
import { buildOntologyIndex, type OntologyIndex } from '@/services/sparql/completion/ontologyIndex'
import { prefixDeclarationEdit } from '@/services/sparql/completion/prefixes'
import { Parser } from 'sparqljs'
import { formatSparqlQuery } from '@/services/sparql/sparqlFormatter'

// Run Monaco's editor services in a bundled same-origin worker. Without this,
// Monaco tries a blob: worker, which the page's Content Security Policy blocks.
self.MonacoEnvironment = {
  getWorker: () => new EditorWorker(),
}

const editorContainer = ref<HTMLElement | null>(null)
const queryStore = useQueryStore()
const tabsStore = useTabsStore()

let editor: monaco.editor.IStandaloneCodeEditor | null = null
const modelCache = new Map<string, monaco.editor.ITextModel>()

// Detect if user prefers dark mode
const colorSchemeQuery = window.matchMedia('(prefers-color-scheme: dark)')
const editorThemeFor = (dark: boolean) => (dark ? 'sparql-theme-dark' : 'sparql-theme-light')

// Register SPARQL language with Monaco
monaco.languages.register({ id: 'sparql' })

// SPARQL Monarch tokenizer
monaco.languages.setMonarchTokensProvider('sparql', {
  defaultToken: '',
  tokenPostfix: '.sparql',
  ignoreCase: true,

  keywords: [
    'SELECT',
    'CONSTRUCT',
    'DESCRIBE',
    'ASK',
    'WHERE',
    'FROM',
    'NAMED',
    'PREFIX',
    'BASE',
    'DISTINCT',
    'REDUCED',
    'ORDER',
    'BY',
    'LIMIT',
    'OFFSET',
    'OPTIONAL',
    'GRAPH',
    'UNION',
    'FILTER',
    'BIND',
    'VALUES',
    'SERVICE',
    'MINUS',
    'EXISTS',
    'NOT',
    'IN',
    'AS',
    'GROUP',
    'HAVING',
    'ASC',
    'DESC',
    'COUNT',
    'SUM',
    'MIN',
    'MAX',
    'AVG',
    'SAMPLE',
    'GROUP_CONCAT',
    'SEPARATOR',
    'STR',
    'LANG',
    'LANGMATCHES',
    'DATATYPE',
    'BOUND',
    'IRI',
    'URI',
    'BNODE',
    'RAND',
    'ABS',
    'CEIL',
    'FLOOR',
    'ROUND',
    'CONCAT',
    'STRLEN',
    'UCASE',
    'LCASE',
    'ENCODE_FOR_URI',
    'CONTAINS',
    'STRSTARTS',
    'STRENDS',
    'STRBEFORE',
    'STRAFTER',
    'YEAR',
    'MONTH',
    'DAY',
    'HOURS',
    'MINUTES',
    'SECONDS',
    'TIMEZONE',
    'TZ',
    'NOW',
    'UUID',
    'STRUUID',
    'MD5',
    'SHA1',
    'SHA256',
    'SHA384',
    'SHA512',
    'COALESCE',
    'IF',
    'STRLANG',
    'STRDT',
    'SAMETERM',
    'ISIRI',
    'ISURI',
    'ISBLANK',
    'ISLITERAL',
    'ISNUMERIC',
    'REGEX',
    'SUBSTR',
    'REPLACE',
    'a',
  ],

  operators: ['=', '!=', '<', '>', '<=', '>=', '&&', '||', '!', '+', '-', '*', '/', '^'],

  // Define token patterns
  tokenizer: {
    root: [
      // Whitespace
      { include: '@whitespace' },

      // Variables
      [/[?$][a-zA-Z_]\w*/, 'variable'],

      // IRIs in angle brackets
      [/<[^>]+>/, 'string.iri'],

      // Prefixed names (prefix:localName)
      [/[a-zA-Z_][\w-]*:[a-zA-Z_][\w-]*/, 'type.identifier'],

      // Keywords
      [
        /[a-zA-Z_]\w*/,
        {
          cases: {
            '@keywords': 'keyword',
            '@default': 'identifier',
          },
        },
      ],

      // Strings (single and double quotes)
      [/"([^"\\]|\\.)*$/, 'string.invalid'], // non-terminated string
      [/'([^'\\]|\\.)*$/, 'string.invalid'], // non-terminated string
      [/"/, 'string', '@string_double'],
      [/'/, 'string', '@string_single'],

      // Numbers
      [/\d+\.\d+([eE][-+]?\d+)?/, 'number.float'],
      [/\d+/, 'number'],

      // Operators
      [/[=!<>]=?/, 'operator'],
      [/[+\-*/^]/, 'operator'],
      [/&&|\|\|/, 'operator'],

      // Delimiters
      [/[{}()[\]]/, '@brackets'],
      [/[;,.]/, 'delimiter'],
    ],

    whitespace: [
      [/[ \t\r\n]+/, ''],
      [/#.*$/, 'comment'],
    ],

    string_double: [
      [/[^\\"]+/, 'string'],
      [/\\./, 'string.escape'],
      [/"/, 'string', '@pop'],
    ],

    string_single: [
      [/[^\\']+/, 'string'],
      [/\\./, 'string.escape'],
      [/'/, 'string', '@pop'],
    ],
  },
})

// Define SPARQL theme colors
monaco.editor.defineTheme('sparql-theme-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'keyword', foreground: 'c586c0', fontStyle: 'bold' },
    { token: 'variable', foreground: '4fc1ff' },
    { token: 'string.iri', foreground: 'ce9178' },
    { token: 'type.identifier', foreground: '9cdcfe' },
    { token: 'string', foreground: 'ce9178' },
    { token: 'number', foreground: 'b5cea8' },
    { token: 'operator', foreground: 'd4d4d4' },
    { token: 'comment', foreground: '6a9955', fontStyle: 'italic' },
  ],
  colors: {
    // Keep in step with the dark tokens in assets/styles/tokens.css
    'editor.background': '#18191c',
    'editor.foreground': '#dcdde1',
    'editorLineNumber.foreground': '#5f636d',
    'editorLineNumber.activeForeground': '#a3a7b0',
    'editor.lineHighlightBackground': '#212226',
    'editor.lineHighlightBorder': '#00000000',
    'editor.selectionBackground': '#264f78',
    'editorCursor.foreground': '#74b3f6',
    'editorIndentGuide.background1': '#26282d',
    'editorWidget.background': '#24252a',
    'editorWidget.border': '#41444c',
    'editorSuggestWidget.background': '#24252a',
    'editorSuggestWidget.border': '#41444c',
    'editorSuggestWidget.selectedBackground': '#33353b',
    'editorHoverWidget.background': '#24252a',
    'editorHoverWidget.border': '#41444c',
  },
})

monaco.editor.defineTheme('sparql-theme-light', {
  base: 'vs',
  inherit: true,
  rules: [
    { token: 'keyword', foreground: 'af00db', fontStyle: 'bold' },
    { token: 'variable', foreground: '001080' },
    { token: 'string.iri', foreground: 'a31515' },
    { token: 'type.identifier', foreground: '0070c1' },
    { token: 'string', foreground: 'a31515' },
    { token: 'number', foreground: '098658' },
    { token: 'operator', foreground: '333333' },
    { token: 'comment', foreground: '008000', fontStyle: 'italic' },
  ],
  colors: {
    // Keep in step with the light tokens in assets/styles/tokens.css
    'editor.background': '#ffffff',
    'editor.foreground': '#16181d',
    'editorLineNumber.foreground': '#9197a3',
    'editorLineNumber.activeForeground': '#565c67',
    'editor.lineHighlightBackground': '#f5f6f8',
    'editor.lineHighlightBorder': '#00000000',
    'editor.selectionBackground': '#b9d6fb',
    'editorCursor.foreground': '#0b62c8',
    'editorIndentGuide.background1': '#eceef2',
    'editorWidget.border': '#c9ced6',
    'editorSuggestWidget.border': '#c9ced6',
    'editorHoverWidget.border': '#c9ced6',
  },
})

// Editing behaviour: `#` comments, bracket pairs, and words that keep a prefixed
// name or variable together so `rdfs:label` and `?person` behave as one token
monaco.languages.setLanguageConfiguration('sparql', {
  comments: { lineComment: '#' },
  brackets: [
    ['{', '}'],
    ['(', ')'],
    ['[', ']'],
  ],
  autoClosingPairs: [
    { open: '{', close: '}' },
    { open: '(', close: ')' },
    { open: '[', close: ']' },
    { open: '"', close: '"', notIn: ['string', 'comment'] },
  ],
  wordPattern: /[?$][A-Za-z_]\w*|[A-Za-z_][\w-]*(?::[\w.-]*)?|:[\w.-]+/,
})

const COMPLETION_KIND: Record<SuggestionKind, monaco.languages.CompletionItemKind> = {
  class: monaco.languages.CompletionItemKind.Class,
  property: monaco.languages.CompletionItemKind.Property,
  individual: monaco.languages.CompletionItemKind.Value,
  prefix: monaco.languages.CompletionItemKind.Module,
  namespace: monaco.languages.CompletionItemKind.Module,
  variable: monaco.languages.CompletionItemKind.Variable,
  keyword: monaco.languages.CompletionItemKind.Keyword,
  function: monaco.languages.CompletionItemKind.Function,
}

// The cache for a backend is indexed once and reused for every keystroke. A
// refresh changes the cache's lastUpdated, which is a single small read to check.
let indexedCache: { backendId: string; index: OntologyIndex } | null = null

async function ontologyIndexFor(backendId: string): Promise<OntologyIndex | null> {
  const metadata = await ontologyCacheService.getMetadata(backendId)
  if (!metadata) {
    indexedCache = null
    return null
  }
  if (
    indexedCache?.backendId === backendId &&
    indexedCache.index.version === metadata.lastUpdated
  ) {
    return indexedCache.index
  }
  const cache = await ontologyCacheService.getCache(backendId)
  if (!cache) return null
  indexedCache = { backendId, index: buildOntologyIndex(cache) }
  return indexedCache.index
}

/** Turns an editor-neutral suggestion into a Monaco completion item. */
function toCompletionItem(
  suggestion: Suggestion,
  queryText: string,
  lineNumber: number
): monaco.languages.CompletionItem {
  const item: monaco.languages.CompletionItem = {
    label: { label: suggestion.label, description: suggestion.description },
    kind: COMPLETION_KIND[suggestion.kind],
    detail: suggestion.detail,
    insertText: suggestion.insertText,
    filterText: suggestion.filterText,
    sortText: suggestion.sortText,
    range: {
      startLineNumber: lineNumber,
      endLineNumber: lineNumber,
      startColumn: suggestion.startColumn,
      endColumn: suggestion.endColumn,
    },
  }
  if (suggestion.snippet) {
    item.insertTextRules = monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
  }
  if (suggestion.documentation) {
    item.documentation = { value: suggestion.documentation }
  }
  if (suggestion.declarePrefix) {
    // Accepting a term whose prefix the query lacks also adds the PREFIX line
    const { prefix, namespace } = suggestion.declarePrefix
    const edit = prefixDeclarationEdit(queryText, prefix, namespace)
    item.additionalTextEdits = [
      {
        range: {
          startLineNumber: edit.lineNumber,
          endLineNumber: edit.lineNumber,
          startColumn: edit.column,
          endColumn: edit.column,
        },
        text: edit.text,
      },
    ]
  }
  if (suggestion.retrigger) {
    item.command = { id: 'editor.action.triggerSuggest', title: 'Suggest' }
  }
  return item
}

// IntelliSense: ontology terms, prefixes and namespaces from the active
// backend's cache, plus keywords, functions and the query's own variables
monaco.languages.registerCompletionItemProvider('sparql', {
  triggerCharacters: [':', '<', '?', '$', '/', '#'],
  provideCompletionItems: async (model, position) => {
    let index: OntologyIndex | null = null
    const backendId = tabsStore.activeTab?.backendId
    if (backendId && getCacheSettings().enableAutocomplete) {
      try {
        index = await ontologyIndexFor(backendId)
      } catch (error) {
        console.error('Failed to load ontology cache for autocomplete:', error)
      }
    }

    const text = model.getValue()
    const result = complete({
      text,
      lineNumber: position.lineNumber,
      column: position.column,
      index,
      settingsPrefixes: getPrefixSettings().prefixes,
    })

    return {
      incomplete: result.incomplete,
      suggestions: result.suggestions.map((suggestion) =>
        toCompletionItem(suggestion, text, position.lineNumber)
      ),
    }
  },
})

// SPARQL validation using sparqljs
const parser = new Parser()

function validateSparql(model: monaco.editor.ITextModel): monaco.editor.IMarkerData[] {
  const markers: monaco.editor.IMarkerData[] = []
  const query = model.getValue()

  if (!query.trim()) {
    return markers
  }

  try {
    parser.parse(query)
  } catch (error: any) {
    // Extract error details from sparqljs parser
    const errorMessage = error.message || 'Syntax error'
    let line = 1
    let column = 1

    // Try to extract line and column from error message
    const locationMatch = errorMessage.match(/line (\d+) column (\d+)/i)
    if (locationMatch) {
      line = parseInt(locationMatch[1], 10)
      column = parseInt(locationMatch[2], 10)
    } else {
      // Try to parse error.hash if available
      if (error.hash && typeof error.hash.line === 'number') {
        line = error.hash.line
        column = error.hash.loc?.first_column || 1
      }
    }

    markers.push({
      severity: monaco.MarkerSeverity.Error,
      startLineNumber: line,
      startColumn: column,
      endLineNumber: line,
      endColumn: column + 1,
      message: errorMessage,
    })
  }

  return markers
}

// Register validation on model changes
monaco.editor.onDidCreateModel((model) => {
  if (model.getLanguageId() === 'sparql') {
    // Validate immediately
    const markers = validateSparql(model)
    monaco.editor.setModelMarkers(model, 'sparql', markers)

    // Validate on content change with debounce
    let validationTimeout: ReturnType<typeof setTimeout>
    model.onDidChangeContent(() => {
      clearTimeout(validationTimeout)
      validationTimeout = setTimeout(() => {
        const newMarkers = validateSparql(model)
        monaco.editor.setModelMarkers(model, 'sparql', newMarkers)
      }, 500) // 500ms debounce
    })
  }
})

// Function to get or create model for a tab
function getOrCreateModel(tabId: string, query: string): monaco.editor.ITextModel {
  const cached = modelCache.get(tabId)
  if (cached) {
    return cached
  }

  // Create new model for this tab
  const model = monaco.editor.createModel(query, 'sparql')

  // Set up validation for this model
  model.onDidChangeContent(() => {
    const markers = validateSparql(model)
    monaco.editor.setModelMarkers(model, 'sparql', markers)
  })

  modelCache.set(tabId, model)

  return model
}

// Keep the model cache in step with the tabs store:
//   - dispose models whose tab has been closed, so they don't accumulate
//   - pull in query changes made outside the editor (AI assistant, history
//     replay, file load) that would otherwise never reach an existing model
watch(
  () => tabsStore.tabs.map((tab) => ({ id: tab.id, query: tab.query })),
  (tabStates) => {
    const liveTabIds = new Set(tabStates.map((tab) => tab.id))

    for (const [tabId, model] of modelCache) {
      if (!liveTabIds.has(tabId)) {
        model.dispose()
        modelCache.delete(tabId)
      }
    }

    for (const { id, query } of tabStates) {
      const model = modelCache.get(id)
      // An equal value means the change originated in this editor, so there is
      // nothing to apply and no risk of an update loop.
      if (model && model.getValue() !== query) {
        model.setValue(query)
      }
    }
  },
  { deep: true }
)

// Function to switch to a tab's model
function switchToTabModel(tabId: string) {
  if (!editor) return

  const tab = tabsStore.getTab(tabId)
  if (!tab) return

  const model = getOrCreateModel(tabId, tab.query)
  editor.setModel(model)
}

// Function to format the current query
function formatQuery() {
  if (!editor) return

  // Don't format if we're in a settings tab
  if (tabsStore.activeTab?.isSettings) return

  const model = editor.getModel()
  if (!model) return

  const currentQuery = model.getValue()
  if (!currentQuery.trim()) return

  try {
    // Get formatting settings
    const settings = getSparqlFormattingSettings()

    // Format the query
    const formattedQuery = formatSparqlQuery(currentQuery, settings)

    // Apply formatted query to editor
    editor.executeEdits('format', [
      {
        range: model.getFullModelRange(),
        text: formattedQuery,
      },
    ])

    // Set cursor to beginning
    editor.setPosition({ lineNumber: 1, column: 1 })
  } catch (error) {
    console.error('Failed to format query:', error)
  }
}

onMounted(() => {
  if (!editorContainer.value) return

  // Create editor without a model initially
  editor = monaco.editor.create(editorContainer.value, {
    model: null, // We'll set the model separately
    language: 'sparql',
    theme: editorThemeFor(colorSchemeQuery.matches),
    fontSize: 13,
    fontFamily:
      'ui-monospace, "SF Mono", "Menlo", "Monaco", "Cascadia Mono", "Ubuntu Mono", "Consolas", monospace',
    lineHeight: 1.6,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    automaticLayout: true,
    tabSize: 2,
    wordWrap: 'on',
    renderWhitespace: 'selection',
    // Suggestions come from the SPARQL provider only, never from words in the document
    wordBasedSuggestions: 'off',
    quickSuggestions: { other: true, comments: false, strings: false },
    suggest: { showStatusBar: true, localityBonus: false },
    bracketPairColorization: { enabled: true },
    padding: { top: 10, bottom: 10 },
    smoothScrolling: true,
    cursorSmoothCaretAnimation: 'on',
    cursorBlinking: 'smooth',
  })

  // Set the model for the active tab
  if (tabsStore.activeTabId) {
    switchToTabModel(tabsStore.activeTabId)
  }

  // Sync editor changes to store (updates the active tab)
  editor.onDidChangeModelContent(() => {
    if (editor && tabsStore.activeTab) {
      const currentValue = editor.getValue()
      // Only update if different to avoid circular updates
      if (currentValue !== tabsStore.activeTab.query) {
        tabsStore.updateTabQuery(tabsStore.activeTab.id, currentValue)
      }
    }
  })

  // Register keyboard shortcut: Cmd+Enter (Mac) or Ctrl+Enter (Win/Linux) to execute query
  editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
    queryStore.executeQuery()
  })

  // Register keyboard shortcut: Cmd+S (Mac) or Ctrl+S (Win/Linux) to save query
  editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, async () => {
    const { useFileOperations } = await import('@/composables/useFileOperations')
    const { saveQuery } = useFileOperations()
    await saveQuery()
  })

  // Register keyboard shortcut: Cmd+O (Mac) or Ctrl+O (Win/Linux) to open query
  editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyO, async () => {
    const { useFileOperations } = await import('@/composables/useFileOperations')
    const { openQuery } = useFileOperations()
    await openQuery()
  })

  // Register keyboard shortcut: Cmd+Shift+F (Mac) or Ctrl+Shift+F (Win/Linux) to format query
  editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyF, () => {
    formatQuery()
  })

  // Listen for format query menu event
  const cleanupFormatMenu = window.electronAPI.menu.onFormatQuery(() => {
    formatQuery()
  })

  // Follow the OS appearance while the app is open
  const handleColorSchemeChange = (event: MediaQueryListEvent) => {
    monaco.editor.setTheme(editorThemeFor(event.matches))
  }
  colorSchemeQuery.addEventListener('change', handleColorSchemeChange)

  // Store cleanup function to call on unmount
  const onUnmountCallbacks = [
    cleanupFormatMenu,
    () => colorSchemeQuery.removeEventListener('change', handleColorSchemeChange),
  ]

  // Watch for tab switches and update the editor model
  watch(
    () => tabsStore.activeTabId,
    (newTabId) => {
      if (newTabId) {
        switchToTabModel(newTabId)
      }
    }
  )

  // Store cleanup callbacks on editor instance for unmount
  ;(editor as any)._onUnmountCallbacks = onUnmountCallbacks
})

onUnmounted(() => {
  // Call cleanup callbacks
  if (editor && (editor as any)._onUnmountCallbacks) {
    ;(editor as any)._onUnmountCallbacks.forEach((cleanup: () => void) => cleanup())
  }

  // Dispose all cached models
  modelCache.forEach((model) => model.dispose())
  modelCache.clear()

  // Dispose the editor
  editor?.dispose()
})
</script>

<style scoped>
.monaco-editor-container {
  flex: 1;
  overflow: hidden;
  background: var(--color-bg-editor);
}
</style>
