import { describe, it, expect } from 'vitest'
import {
  PrefixTable,
  derivePrefixName,
  parseDeclaredPrefixes,
  prefixDeclarationEdit,
  splitIri,
} from '../prefixes'

const RDFS = 'http://www.w3.org/2000/01/rdf-schema#'
const EX = 'http://example.org/hr#'

describe('parseDeclaredPrefixes', () => {
  it('reads declarations of any case, hyphenated names and the default prefix', () => {
    const declared = parseDeclaredPrefixes(
      `PREFIX rdfs: <${RDFS}>\nprefix my-ns:<http://a/>\nPREFIX : <http://d/>\nPREFIX broken: <`
    )
    expect([...declared]).toEqual([
      ['rdfs', RDFS],
      ['my-ns', 'http://a/'],
      ['', 'http://d/'],
    ])
  })
})

describe('splitIri', () => {
  it('splits at the last # or /', () => {
    expect(splitIri(EX + 'Person')).toEqual({ namespace: EX, localName: 'Person' })
    expect(splitIri('http://a/b/c')).toEqual({ namespace: 'http://a/b/', localName: 'c' })
    expect(splitIri('urn:isbn:1')).toEqual({ namespace: '', localName: 'urn:isbn:1' })
    expect(splitIri('http://a/b/')).toEqual({ namespace: '', localName: 'http://a/b/' })
  })
})

describe('derivePrefixName', () => {
  const none = new Set<string>()
  it.each([
    ['http://data.acme.com/hr/ontology#', 'hr'],
    ['http://example.org/geo/', 'geo'],
    ['http://example.org/ns/1.0/', 'example'],
    ['https://www.acme-corp.com/', 'acmecorp'],
    ['http://purl.org/vocab/v2/', 'org'],
    ['urn:x:', 'x'],
    ['http://123.45/', 'ns'],
  ])('names %s as %s', (namespace, expected) => {
    expect(derivePrefixName(namespace, none)).toBe(expected)
  })

  it('numbers a name that is already taken', () => {
    expect(derivePrefixName('http://example.org/geo/', new Set(['geo', 'geo2']))).toBe('geo3')
  })
})

describe('PrefixTable', () => {
  const table = new PrefixTable(
    new Map([
      ['r', RDFS],
      ['foaf', 'http://not-foaf/'],
    ]),
    [
      { prefix: 'rdfs', namespace: RDFS },
      { prefix: 'foaf', namespace: 'http://xmlns.com/foaf/0.1/' },
      { prefix: 'skos', namespace: 'http://www.w3.org/2004/02/skos/core#' },
      { prefix: 'bad', namespace: '' },
    ],
    [EX, 'http://www.w3.org/2002/07/owl#', 'http://www.w3.org/2004/02/skos/core#', '']
  )

  it('orders bindings query first, then settings, then cache', () => {
    expect(table.bindings.map((b) => `${b.prefix}:${b.source}`)).toEqual([
      'r:query',
      'foaf:query',
      'rdfs:settings',
      'skos:settings',
      'hr:cache',
      'owl:cache',
    ])
  })

  it('lets the query win a name, and prefers the declared prefix for a namespace', () => {
    expect(table.forPrefix('foaf')?.namespace).toBe('http://not-foaf/')
    expect(table.forNamespace(RDFS)?.prefix).toBe('r')
    expect(table.forPrefix('rdfs')?.namespace).toBe(RDFS)
    expect(table.forPrefix('nope')).toBeUndefined()
  })

  it('names cache namespaces by convention, or from their IRI', () => {
    expect(table.forNamespace('http://www.w3.org/2002/07/owl#')).toMatchObject({
      prefix: 'owl',
      source: 'cache',
    })
    expect(table.forNamespace(EX)?.prefix).toBe('hr')
  })

  it('derives a name when the conventional one is taken by another namespace', () => {
    const clash = new PrefixTable(
      new Map([['owl', 'http://mine/']]),
      [],
      ['http://www.w3.org/2002/07/owl#']
    )
    expect(clash.forNamespace('http://www.w3.org/2002/07/owl#')?.prefix).not.toBe('owl')
  })

  it('writes IRIs as prefixed names only when that is legal', () => {
    expect(table.write(EX + 'Person')).toMatchObject({
      text: 'hr:Person',
      binding: { source: 'cache' },
    })
    expect(table.write(RDFS + 'label').text).toBe('r:label')
    expect(table.write(EX + 'a.b-c_1').text).toBe('hr:a.b-c_1')
    expect(table.write(EX + 'New(York)')).toEqual({ text: `<${EX}New(York)>`, binding: null })
    expect(table.write(EX + 'ends.').binding).toBeNull()
    expect(table.write(EX).binding).toBeNull()
    expect(table.write('http://unknown/x')).toEqual({ text: '<http://unknown/x>', binding: null })
  })

  it('uses the longest namespace that matches', () => {
    const nested = new PrefixTable(new Map(), [
      { prefix: 'a', namespace: 'http://a/' },
      { prefix: 'ab', namespace: 'http://a/b/' },
    ])
    expect(nested.write('http://a/b/c').text).toBe('ab:c')
    expect(nested.shorten('http://a/x')).toMatchObject({ local: 'x' })
  })
})

describe('prefixDeclarationEdit', () => {
  it('goes after the last declaration in the prologue', () => {
    const query = `# comment\nPREFIX a: <http://a/>\nBASE <http://b/>\n\nSELECT * WHERE { ?s ?p ?o }\n# PREFIX not: <x>`
    expect(prefixDeclarationEdit(query, 'ex', EX)).toEqual({
      lineNumber: 4,
      column: 1,
      text: `PREFIX ex: <${EX}>\n`,
    })
  })

  it('starts a prologue at the top, separated from the query', () => {
    expect(prefixDeclarationEdit('SELECT * WHERE {}', 'ex', EX)).toEqual({
      lineNumber: 1,
      column: 1,
      text: `PREFIX ex: <${EX}>\n\n`,
    })
    expect(prefixDeclarationEdit('\nSELECT *', 'ex', EX).text).toBe(`PREFIX ex: <${EX}>\n`)
    expect(prefixDeclarationEdit('', 'ex', EX).text).toBe(`PREFIX ex: <${EX}>\n`)
  })

  it('appends when the prologue is the whole document', () => {
    expect(prefixDeclarationEdit('PREFIX a: <http://a/>', 'ex', EX)).toEqual({
      lineNumber: 1,
      column: 22,
      text: `\nPREFIX ex: <${EX}>`,
    })
  })
})
