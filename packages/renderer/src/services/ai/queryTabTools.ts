/**
 * AI tools that read the active query tab: the query in the editor and the
 * results of its last run. Nothing here touches the backend.
 */

import type { Tab } from '../../stores/tabs'
import { detectQueryType } from '../sparql/queryDetector'
import { rdfProcessor } from '../rdf/rdfProcessor'

export const DEFAULT_RESULTS_PAGE_SIZE = 20
export const MAX_RESULTS_PAGE_SIZE = 100
/** Longest cell value sent to the model; longer ones are cut and marked */
export const MAX_CELL_CHARS = 500

interface Outcome {
  success: boolean
  result?: unknown
  error?: string
}

interface RdfTerm {
  termType: string
  value: string
  language?: string
  datatype?: { value: string }
}

const XSD_STRING = 'http://www.w3.org/2001/XMLSchema#string'
const RDF_LANG_STRING = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#langString'

// Parsed triples per results object, so paging does not re-parse the Turtle.
const tripleCache = new WeakMap<object, Promise<string[]>>()

function queryTab(tab: Tab | null | undefined): Tab | null {
  return tab && !tab.isSettings ? tab : null
}

function clip(value: string): string {
  return value.length > MAX_CELL_CHARS
    ? `${value.slice(0, MAX_CELL_CHARS)}… [${value.length - MAX_CELL_CHARS} more characters]`
    : value
}

function intArg(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = parseInt(String(value ?? ''), 10)
  return Math.min(max, Math.max(min, Number.isNaN(parsed) ? fallback : parsed))
}

/** Whether the editor text differs from the query that produced the results */
function changedSinceRun(tab: Tab): boolean | null {
  return tab.executedQuery == null ? null : tab.executedQuery !== tab.query
}

function selectBindings(tab: Tab): Array<Record<string, { value: string }>> {
  return tab.results?.data?.results?.bindings ?? []
}

function formatTerm(term: RdfTerm): string {
  if (term.termType === 'NamedNode') return `<${term.value}>`
  if (term.termType === 'BlankNode') return `_:${term.value}`
  const text = JSON.stringify(clip(term.value))
  if (term.language) return `${text}@${term.language}`
  const datatype = term.datatype?.value
  return datatype && datatype !== XSD_STRING && datatype !== RDF_LANG_STRING
    ? `${text}^^<${datatype}>`
    : text
}

function triplesOf(results: { data?: unknown }): Promise<string[]> {
  let parsed = tripleCache.get(results)
  if (!parsed) {
    parsed = rdfProcessor
      .parseTurtle(typeof results.data === 'string' ? results.data : '')
      .then((dataset) =>
        [...dataset].map(
          (quad) =>
            `${formatTerm(quad.subject)} ${formatTerm(quad.predicate)} ${formatTerm(quad.object)} .`
        )
      )
    tripleCache.set(results, parsed)
  }
  return parsed
}

function resultKind(tab: Tab): string {
  return String(tab.results?.queryType ?? tab.queryType ?? '').toUpperCase()
}

/** Short description of the tab's result state, without the data */
function resultStatus(tab: Tab): Record<string, unknown> {
  if (tab.isExecuting) return { status: 'running' }
  if (tab.error) return { status: 'error', error: tab.error }
  if (!tab.results) return { status: 'none' }

  const kind = resultKind(tab)
  const status: Record<string, unknown> = {
    status: 'available',
    type: kind.toLowerCase() || 'unknown',
    executedAt: tab.lastExecutedAt ? new Date(tab.lastExecutedAt).toISOString() : null,
    queryChangedSinceRun: changedSinceRun(tab),
  }
  if (kind === 'SELECT') {
    status.totalRows = selectBindings(tab).length
    status.columns = tab.results.data?.head?.vars ?? []
  }
  return status
}

/**
 * The query in the active tab's editor, with the state of its last run.
 */
export function getCurrentQuery(tab: Tab | null | undefined): Outcome {
  const active = queryTab(tab)
  if (!active) {
    return {
      success: true,
      result: { open: false, message: 'No query tab is active in the editor.' },
    }
  }

  const query = active.query
  return {
    success: true,
    result: {
      open: true,
      tabName: active.name,
      empty: query.trim() === '',
      query,
      queryType: detectQueryType(query),
      unsavedChanges: active.isDirty,
      results: resultStatus(active),
    },
  }
}

/**
 * One page of the active tab's results from its last run.
 */
export async function getQueryResults(
  tab: Tab | null | undefined,
  args: Record<string, unknown>
): Promise<Outcome> {
  const active = queryTab(tab)
  if (!active) {
    return {
      success: true,
      result: { available: false, message: 'No query tab is active in the editor.' },
    }
  }

  const state = resultStatus(active)
  if (state.status !== 'available') {
    const messages: Record<string, string> = {
      running: 'The query is still running; there are no results yet.',
      error: 'The last run of this query failed.',
      none: 'This tab has no results. The query has not been run in this session.',
    }
    return {
      success: true,
      result: { available: false, ...state, message: messages[String(state.status)] },
    }
  }

  const kind = resultKind(active)
  const base = {
    available: true,
    type: state.type,
    executedAt: state.executedAt,
    queryChangedSinceRun: state.queryChangedSinceRun,
  }

  if (kind === 'ASK') {
    const data = active.results.data
    return { success: true, result: { ...base, answer: data?.boolean ?? data } }
  }

  const pageSize = intArg(args.pageSize, DEFAULT_RESULTS_PAGE_SIZE, 1, MAX_RESULTS_PAGE_SIZE)
  const page = intArg(args.page, 1, 1, Number.MAX_SAFE_INTEGER)
  const offset = (page - 1) * pageSize
  const paging = (total: number) => {
    const totalPages = Math.ceil(total / pageSize)
    return { page, pageSize, totalPages, hasMore: page < totalPages }
  }

  if (kind === 'SELECT') {
    const bindings = selectBindings(active)
    const rows = bindings.slice(offset, offset + pageSize).map((binding) => {
      const row: Record<string, string> = {}
      for (const [name, term] of Object.entries(binding)) {
        row[name] = clip(String(term.value))
      }
      return row
    })
    return {
      success: true,
      result: {
        ...base,
        columns: state.columns,
        totalRows: bindings.length,
        ...paging(bindings.length),
        count: rows.length,
        rows,
      },
    }
  }

  if (kind === 'CONSTRUCT' || kind === 'DESCRIBE') {
    try {
      const triples = await triplesOf(active.results)
      const slice = triples.slice(offset, offset + pageSize)
      return {
        success: true,
        result: {
          ...base,
          format: 'n-triples',
          totalTriples: triples.length,
          ...paging(triples.length),
          count: slice.length,
          triples: slice,
        },
      }
    } catch {
      // Not parseable as Turtle: page over the raw text by line instead.
      const lines = String(active.results.data ?? '').split('\n')
      const slice = lines.slice(offset, offset + pageSize).map(clip)
      return {
        success: true,
        result: {
          ...base,
          format: 'text',
          totalLines: lines.length,
          ...paging(lines.length),
          count: slice.length,
          lines: slice,
        },
      }
    }
  }

  return {
    success: false,
    error: `Results of type "${kind || 'unknown'}" cannot be read`,
  }
}
