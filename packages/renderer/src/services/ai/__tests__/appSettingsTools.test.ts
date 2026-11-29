import { beforeEach, describe, expect, it } from 'vitest'
import type { BackendConfig } from '../../../types/backends'
import { executeTool } from '../toolExecutor'
import { getAppSettings, redactUrl, SETTINGS_SECTIONS } from '../appSettingsTools'
import {
  saveAISettings,
  saveCacheSettings,
  getCacheSettings,
  saveQueryContextSettings,
  savePrefixSettings,
  getAISettings,
  getQuerySettings,
  getSparqlFormattingSettings,
} from '../../preferences/appSettings'
import { setViewPreference } from '../../preferences/viewPreferences'

function backend(overrides: Partial<BackendConfig> = {}): BackendConfig {
  return {
    id: 'b1',
    name: 'Local',
    type: 'sparql-1.1',
    endpoint: 'http://localhost:7200/repositories/x',
    authType: 'none',
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  }
}

function read(section?: string, context = {}) {
  const outcome = getAppSettings(section === undefined ? {} : { section }, context)
  expect(outcome.success).toBe(true)
  return outcome.result as Record<string, any>
}

beforeEach(() => {
  localStorage.clear()
})

describe('redactUrl', () => {
  it('strips userinfo and leaves other URLs and non-URLs alone', () => {
    expect(redactUrl('https://bob:secret@host.example/v1')).toBe('https://host.example/v1')
    expect(redactUrl('https://token@host.example/')).toBe('https://host.example/')
    expect(redactUrl('https://host.example/v1')).toBe('https://host.example/v1')
    expect(redactUrl('not a url')).toBe('not a url')
  })
})

describe('getAppSettings', () => {
  it('returns every section by default, with defaults when nothing is stored', () => {
    const r = read()
    expect(Object.keys(r)).toEqual([...SETTINGS_SECTIONS, 'notes'])
    expect(r.query).toEqual(getQuerySettings())
    expect(r.cache).toEqual(getCacheSettings())
    expect(r.formatting).toEqual(getSparqlFormattingSettings())
    expect(r.prefixes.map((p: any) => p.prefix)).toContain('rdf')
    expect(r.resultViews).toEqual({ select: 'table', construct: 'entity-table', ask: 'badge' })
    expect(r.backends).toEqual([])
    expect(r.notes).toMatch(/milliseconds/)
  })

  it('returns only the requested section', () => {
    const r = read('query')
    expect(Object.keys(r)).toEqual(['query', 'notes'])
  })

  it('treats an empty section as all sections', () => {
    expect(Object.keys(read(''))).toHaveLength(SETTINGS_SECTIONS.length + 1)
  })

  it('rejects an unknown section and lists the valid ones', () => {
    const outcome = getAppSettings({ section: 'secrets' })
    expect(outcome.success).toBe(false)
    expect(outcome.error).toContain('"secrets"')
    expect(outcome.error).toContain('backends')
  })

  it('never returns the AI API key or URL credentials', () => {
    saveAISettings({
      ...getAISettings(),
      endpoint: 'https://user:pw@llm.example/v1',
      apiKey: 'sk-very-secret',
      model: 'gpt-x',
      summaryModel: 'gpt-mini',
    })
    const r = read('ai')
    expect(JSON.stringify(r)).not.toContain('sk-very-secret')
    expect(JSON.stringify(r)).not.toContain('pw@')
    expect(r.ai).toMatchObject({
      endpoint: 'https://llm.example/v1',
      model: 'gpt-x',
      summaryModel: 'gpt-mini',
      apiKeySet: true,
    })
    expect(r.ai).not.toHaveProperty('apiKey')
  })

  it('reports an unset API key and summary model', () => {
    expect(read('ai').ai).toMatchObject({ apiKeySet: false, summaryModel: null })
    saveAISettings({ ...getAISettings(), apiKey: '   ' })
    expect(read('ai').ai.apiKeySet).toBe(false)
  })

  it('reflects stored settings', () => {
    saveCacheSettings({ ...getCacheSettings(), defaultMaxElements: 7 })
    savePrefixSettings({ prefixes: [{ prefix: 'ex', namespace: 'http://ex.org/' }] })
    setViewPreference('select', 'json')
    const r = read()
    expect(r.cache.defaultMaxElements).toBe(7)
    expect(r.prefixes).toEqual([{ prefix: 'ex', namespace: 'http://ex.org/' }])
    expect(r.resultViews.select).toBe('json')
  })

  it('summarizes query context without its content', () => {
    saveQueryContextSettings({ enabled: true, content: 'Always use LIMIT.' })
    const r = read('queryContext')
    expect(r.queryContext).toEqual({
      enabled: true,
      characters: 17,
      note: expect.stringContaining('getQueryContext'),
    })
  })

  it('describes backends without credentials and flags the active one', () => {
    const backends = [
      backend({
        id: 'b1',
        endpoint: 'https://admin:hunter2@graph.example/sparql',
        authType: 'basic',
        allowInsecure: true,
        cacheConfig: {
          enabled: true,
          ttl: 1000,
          maxElements: 50,
          queries: { classes: 'SELECT ...', properties: '', individuals: '' },
        },
      }),
      backend({
        id: 'b2',
        name: 'Studio',
        type: 'graphstudio',
        providerConfig: JSON.stringify({ graphmartUri: 'urn:gm', selectedLayers: ['l1'] }),
        cacheConfig: {
          enabled: false,
          ttl: 5,
          maxElements: 5,
          queries: { classes: '', properties: '', individuals: '' },
        },
      }),
      backend({ id: 'b3', providerConfig: '{not json' }),
    ]
    const r = read('backends', { backends, activeBackendId: 'b2' })
    expect(JSON.stringify(r)).not.toContain('hunter2')
    expect(r.backends[0]).toEqual({
      id: 'b1',
      name: 'Local',
      type: 'sparql-1.1',
      endpoint: 'https://graph.example/sparql',
      authType: 'basic',
      allowInsecure: true,
      activeInCurrentTab: false,
      providerConfig: undefined,
      ontologyCache: { enabled: true, ttlMs: 1000, maxElements: 50, customQueries: true },
    })
    expect(r.backends[1]).toMatchObject({
      activeInCurrentTab: true,
      providerConfig: { graphmartUri: 'urn:gm', selectedLayers: ['l1'] },
      ontologyCache: { customQueries: false },
    })
    expect(r.backends[2]).toMatchObject({
      allowInsecure: false,
      providerConfig: '{not json',
      ontologyCache: null,
    })
  })

  it('is dispatched by the tool executor with the active backend', async () => {
    const outcome = await executeTool(
      { id: 'tc', name: 'getAppSettings', arguments: { section: 'backends' } } as any,
      { backendId: 'b1', backends: [backend()] }
    )
    expect(outcome.success).toBe(true)
    expect((outcome.result as any).backends[0].activeInCurrentTab).toBe(true)
  })
})
