import { describe, it, expect, vi } from 'vitest'
import type { Tab } from '../../../stores/tabs'
import { executeTool } from '../toolExecutor'
import { getCurrentQuery, getQueryResults, MAX_CELL_CHARS } from '../queryTabTools'
import { rdfProcessor } from '../../rdf/rdfProcessor'

const QUERY = 'SELECT ?s ?name WHERE { ?s <http://ex.org/name> ?name }'

function tab(overrides: Partial<Tab> = {}): Tab {
  return {
    id: 't1',
    name: 'Untitled-1',
    query: QUERY,
    results: null,
    error: null,
    isExecuting: false,
    queryType: null,
    filePath: null,
    isDirty: true,
    backendId: 'b1',
    savedContent: null,
    createdAt: 0,
    lastExecutedAt: null,
    ...overrides,
  }
}

function selectTab(rowCount: number, overrides: Partial<Tab> = {}): Tab {
  const bindings = Array.from({ length: rowCount }, (_, i) => ({
    s: { type: 'uri', value: `http://ex.org/p${i}` },
    name: { type: 'literal', value: `Person ${i}` },
  }))
  return tab({
    results: {
      queryType: 'SELECT',
      data: { head: { vars: ['s', 'name'] }, results: { bindings } },
    },
    queryType: 'SELECT',
    executedQuery: QUERY,
    lastExecutedAt: Date.UTC(2026, 10, 29),
    ...overrides,
  })
}

const TURTLE = `@prefix ex: <http://ex.org/> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
ex:a ex:knows ex:b ;
  ex:name "Ann"@en ;
  ex:age "42"^^xsd:integer ;
  ex:note "plain" .
_:x ex:knows ex:a .`

function constructTab(data: unknown = TURTLE, queryType = 'CONSTRUCT'): Tab {
  return tab({ results: { queryType, data }, queryType: queryType as Tab['queryType'] })
}

describe('getCurrentQuery', () => {
  it('reports that no query tab is open', () => {
    for (const t of [null, undefined, tab({ isSettings: true, settingsType: 'ai' })]) {
      expect(getCurrentQuery(t)).toEqual({
        success: true,
        result: { open: false, message: 'No query tab is active in the editor.' },
      })
    }
  })

  it('returns the editor text and a tab that has not been run', () => {
    const r = getCurrentQuery(tab()).result as any
    expect(r).toEqual({
      open: true,
      tabName: 'Untitled-1',
      empty: false,
      query: QUERY,
      queryType: 'SELECT',
      unsavedChanges: true,
      results: { status: 'none' },
    })
  })

  it('flags an empty editor and an unparseable query', () => {
    expect((getCurrentQuery(tab({ query: '  ' })).result as any).empty).toBe(true)
    expect((getCurrentQuery(tab({ query: 'SELEC' })).result as any).queryType).toBeNull()
  })

  it('describes running, failed and available results without the data', () => {
    const state = (t: Tab) => (getCurrentQuery(t).result as any).results
    expect(state(tab({ isExecuting: true }))).toEqual({ status: 'running' })
    expect(state(tab({ error: 'Bad request' }))).toEqual({ status: 'error', error: 'Bad request' })
    expect(state(selectTab(45))).toEqual({
      status: 'available',
      type: 'select',
      executedAt: '2026-11-29T00:00:00.000Z',
      queryChangedSinceRun: false,
      totalRows: 45,
      columns: ['s', 'name'],
    })
  })

  it('notices when the editor changed after the run, or cannot tell', () => {
    const state = (t: Tab) => (getCurrentQuery(t).result as any).results
    expect(state(selectTab(1, { query: `${QUERY} LIMIT 5` })).queryChangedSinceRun).toBe(true)
    expect(state(selectTab(1, { executedQuery: undefined })).queryChangedSinceRun).toBeNull()
    expect(state(constructTab()).executedAt).toBeNull()
  })
})

describe('getQueryResults', () => {
  it('explains why there is nothing to read', async () => {
    const result = async (t: Tab | null) => (await getQueryResults(t, {})).result as any
    expect(await result(null)).toEqual({
      available: false,
      message: 'No query tab is active in the editor.',
    })
    expect(await result(tab())).toMatchObject({ available: false, status: 'none' })
    expect(await result(tab({ isExecuting: true }))).toMatchObject({ status: 'running' })
    expect(await result(tab({ error: 'Timeout' }))).toMatchObject({
      available: false,
      status: 'error',
      error: 'Timeout',
      message: 'The last run of this query failed.',
    })
  })

  it('returns the first page of SELECT rows by default', async () => {
    const r = (await getQueryResults(selectTab(45), {})).result as any
    expect(r).toMatchObject({
      available: true,
      type: 'select',
      columns: ['s', 'name'],
      totalRows: 45,
      page: 1,
      pageSize: 20,
      totalPages: 3,
      hasMore: true,
      count: 20,
      queryChangedSinceRun: false,
    })
    expect(r.rows[0]).toEqual({ s: 'http://ex.org/p0', name: 'Person 0' })
  })

  it('pages to the end and past it', async () => {
    const t = selectTab(45)
    const last = (await getQueryResults(t, { page: '3' })).result as any
    expect(last.count).toBe(5)
    expect(last.hasMore).toBe(false)
    expect(last.rows[4].name).toBe('Person 44')

    const beyond = (await getQueryResults(t, { page: 9 })).result as any
    expect(beyond).toMatchObject({ count: 0, rows: [], hasMore: false, totalPages: 3 })
  })

  it('clamps page and page size', async () => {
    const t = selectTab(250)
    const big = (await getQueryResults(t, { pageSize: '5000' })).result as any
    expect(big).toMatchObject({ pageSize: 100, count: 100, totalPages: 3 })
    const junk = (await getQueryResults(t, { page: '-4', pageSize: 'abc' })).result as any
    expect(junk).toMatchObject({ page: 1, pageSize: 20 })
    const tiny = (await getQueryResults(t, { pageSize: 0 })).result as any
    expect(tiny.pageSize).toBe(1)
  })

  it('handles an empty SELECT result and missing bindings', async () => {
    expect((await getQueryResults(selectTab(0), {})).result).toMatchObject({
      totalRows: 0,
      totalPages: 0,
      hasMore: false,
      rows: [],
    })
    const bare = tab({ results: { queryType: 'SELECT', data: {} } })
    expect((await getQueryResults(bare, {})).result).toMatchObject({ totalRows: 0, columns: [] })
  })

  it('cuts very long cell values', async () => {
    const t = selectTab(1)
    t.results.data.results.bindings[0].name.value = 'x'.repeat(MAX_CELL_CHARS + 250)
    const r = (await getQueryResults(t, {})).result as any
    expect(r.rows[0].name).toBe(`${'x'.repeat(MAX_CELL_CHARS)}… [250 more characters]`)
  })

  it('returns the ASK answer', async () => {
    const ask = (data: unknown) => tab({ results: { queryType: 'ASK', data }, queryType: 'ASK' })
    expect((await getQueryResults(ask({ boolean: false }), {})).result).toMatchObject({
      available: true,
      type: 'ask',
      answer: false,
    })
    expect(((await getQueryResults(ask(true), {})).result as any).answer).toBe(true)
  })

  it('pages over CONSTRUCT triples as N-Triples', async () => {
    const t = constructTab()
    const first = (await getQueryResults(t, { pageSize: 4 })).result as any
    expect(first).toMatchObject({
      type: 'construct',
      format: 'n-triples',
      totalTriples: 5,
      totalPages: 2,
      hasMore: true,
      count: 4,
    })
    const second = (await getQueryResults(t, { pageSize: 4, page: 2 })).result as any
    const all = [...first.triples, ...second.triples]
    expect(all).toContain('<http://ex.org/a> <http://ex.org/knows> <http://ex.org/b> .')
    expect(all).toContain('<http://ex.org/a> <http://ex.org/name> "Ann"@en .')
    expect(all).toContain(
      '<http://ex.org/a> <http://ex.org/age> "42"^^<http://www.w3.org/2001/XMLSchema#integer> .'
    )
    expect(all).toContain('<http://ex.org/a> <http://ex.org/note> "plain" .')
    expect(
      all.some((line) => /^_:\S+ <http:\/\/ex\.org\/knows> <http:\/\/ex\.org\/a> \.$/.test(line))
    ).toBe(true)
  })

  it('parses the Turtle once per result set', async () => {
    const spy = vi.spyOn(rdfProcessor, 'parseTurtle')
    const t = constructTab(TURTLE, 'DESCRIBE')
    await getQueryResults(t, {})
    const r = (await getQueryResults(t, { page: 2 })).result as any
    expect(r.type).toBe('describe')
    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockRestore()
  })

  it('falls back to lines of text when the Turtle does not parse', async () => {
    const r = (await getQueryResults(constructTab('not turtle at all {\nline two'), {}))
      .result as any
    expect(r).toMatchObject({
      format: 'text',
      totalLines: 2,
      hasMore: false,
      lines: ['not turtle at all {', 'line two'],
    })
    const empty = (await getQueryResults(constructTab(null), {})).result as any
    expect(empty).toMatchObject({ format: 'n-triples', totalTriples: 0, triples: [] })
  })

  it('rejects a result type it cannot read', async () => {
    const odd = tab({ results: { data: 'x' } })
    expect(await getQueryResults(odd, {})).toEqual({
      success: false,
      error: 'Results of type "unknown" cannot be read',
    })
  })
})

describe('executeTool dispatch', () => {
  it('routes both tools to the active tab', async () => {
    const t = selectTab(3)
    const call = (name: string, args = {}) =>
      executeTool(
        { id: 'c', name, arguments: args, status: 'approved' },
        { backendId: 'b1', tab: t }
      )
    expect(((await call('getCurrentQuery')).result as any).query).toBe(QUERY)
    expect(((await call('getQueryResults', { pageSize: '2' })).result as any).count).toBe(2)
  })
})
