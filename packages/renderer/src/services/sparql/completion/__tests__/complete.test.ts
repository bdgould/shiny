import { describe, it, expect } from 'vitest'
import { complete, type Suggestion } from '../complete'
import { buildOntologyIndex } from '../ontologyIndex'
import { EX, GEO, sampleCache } from './fixtures'

const index = buildOntologyIndex(sampleCache())
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#'
const settingsPrefixes = [
  { prefix: 'rdf', namespace: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#' },
  { prefix: 'rdfs', namespace: RDFS },
  { prefix: 'foaf', namespace: 'http://xmlns.com/foaf/0.1/' },
]

/** Completions at the `|` marker. */
function at(marked: string, withIndex = true) {
  const offset = marked.indexOf('|')
  const before = marked.slice(0, offset)
  const lineNumber = before.split('\n').length
  const column = before.length - before.lastIndexOf('\n')
  return complete({
    text: marked.replace('|', ''),
    lineNumber,
    column,
    index: withIndex ? index : null,
    settingsPrefixes,
  })
}
const labels = (marked: string, kinds?: Suggestion['kind'][]) =>
  at(marked)
    .suggestions.filter((s) => !kinds || kinds.includes(s.kind))
    .map((s) => s.label)
const pick = (marked: string, label: string) => {
  const found = at(marked).suggestions.find((s) => s.label === label)
  if (!found) throw new Error(`no suggestion ${label}`)
  return found
}
const TERMS: Suggestion['kind'][] = ['class', 'property', 'individual']
const WHERE = 'SELECT * WHERE {\n  '

describe('complete: ontology terms by name', () => {
  it('offers cached terms written with a prefix named from the cache namespace', () => {
    expect(labels(WHERE + '?s a Per|', TERMS)).toEqual([
      'hr:Person',
      'hr:PersonnelFile',
      'hr:person_id',
    ])
  })

  it('replaces the typed word and declares the prefix the term needs', () => {
    expect(pick(WHERE + '?s a Per|', 'hr:Person')).toMatchObject({
      insertText: 'hr:Person',
      kind: 'class',
      detail: 'Class',
      startColumn: 8,
      endColumn: 11,
      declarePrefix: { prefix: 'hr', namespace: EX },
    })
  })

  it('uses a prefix the query already declares and adds nothing', () => {
    const query = `PREFIX people: <${EX}>\n${WHERE}?s a Per|`
    const person = pick(query, 'people:Person')
    expect(person.declarePrefix).toBeUndefined()
    expect(person.documentation).toContain(`\`${EX}Person\``)
  })

  it('falls back to a full IRI when the local name cannot be prefixed', () => {
    expect(pick(WHERE + '?s ?p York|', `<${GEO}city/New(York)>`)).toMatchObject({
      insertText: `<${GEO}city/New(York)>`,
      declarePrefix: undefined,
    })
  })

  it('finds terms by label and shows the label beside the name', () => {
    const given = pick(WHERE + '?s given|', 'hr:firstName')
    expect(given).toMatchObject({ description: 'given name', detail: 'Datatype property' })
    // The filter text carries the label so the editor keeps the match as typing continues
    expect(given.filterText).toBe('hr:firstName firstName given name')
    expect(given.documentation).toBe(
      `**given name**\n\n\`${EX}firstName\`\n\nDomain: \`hr:Person\`\n\nRange: \`<http://www.w3.org/2001/XMLSchema#string>\``
    )
    expect(pick(WHERE + '?s ?p ali|', 'hr:alice').documentation).toContain('Type: `hr:Person`')
  })

  it('ranks the types that fit the position first', () => {
    expect(labels(WHERE + '?s |', TERMS).slice(0, 4)).toEqual([
      'hr:worksFor',
      'hr:firstName',
      'geo:locatedIn',
      'hr:person_id',
    ])
    expect(labels(WHERE + '?s a |', TERMS).slice(0, 3)).toEqual([
      'geo:Place',
      'hr:Person',
      'hr:PersonnelFile',
    ])
    expect(labels(WHERE + '|', TERMS)[0]).toBe('hr:alice')
    expect(labels(WHERE + '?s hr:worksFor |', TERMS)[0]).toBe('hr:alice')
  })

  it('does not list the whole ontology for an empty word outside a triple pattern', () => {
    expect(labels('SELECT |', TERMS)).toEqual([])
    expect(labels('SELECT Per|', TERMS)).toContain('hr:Person')
  })

  it('keeps the sort order it computed', () => {
    const sorts = at(WHERE + '?s a Per|').suggestions.filter((s) => s.kind === 'class')
    expect(sorts.map((s) => s.sortText)).toEqual(['10000', '10001'])
  })
})

describe('complete: prefixed names', () => {
  it('lists the terms in a namespace as soon as the colon is typed', () => {
    const query = `PREFIX ex: <${EX}>\n${WHERE}?s ex:|`
    expect(labels(query)).toEqual([
      'ex:worksFor',
      'ex:firstName',
      'ex:person_id',
      'ex:alice',
      'ex:Person',
      'ex:PersonnelFile',
    ])
  })

  it('replaces the whole prefixed name, not just the part after the colon', () => {
    const query = `PREFIX ex: <${EX}>\n${WHERE}?s a ex:Pers|`
    expect(pick(query, 'ex:Person')).toMatchObject({ startColumn: 8, endColumn: 15 })
    expect(labels(query)).toEqual(['ex:Person', 'ex:PersonnelFile', 'ex:person_id'])
  })

  it('works with a known but undeclared prefix and declares it on accept', () => {
    expect(pick(WHERE + '?s hr:first|', 'hr:firstName').declarePrefix).toEqual({
      prefix: 'hr',
      namespace: EX,
    })
  })

  it('offers core vocabulary for standard namespaces the cache does not hold', () => {
    expect(labels(WHERE + '?s rdfs:la|')).toEqual(['rdfs:label'])
    expect(pick(WHERE + '?s rdfs:la|', 'rdfs:label')).toMatchObject({
      kind: 'property',
      declarePrefix: { prefix: 'rdfs', namespace: RDFS },
      documentation: `\`${RDFS}label\``,
    })
    expect(labels(WHERE + '?s a rdfs:|')[0]).toBe('rdfs:Class')
  })

  it('offers nothing for a prefix nobody knows', () => {
    expect(at(WHERE + '?s zz:a|')).toEqual({ suggestions: [], incomplete: false })
  })
})

describe('complete: full IRIs', () => {
  it('completes an IRI from its start and replaces from the opening bracket', () => {
    const typed = `${WHERE}?s a <http://example.org/hr#Pers|`
    expect(labels(typed, TERMS)).toEqual([
      `<${EX}Person>`,
      `<${EX}PersonnelFile>`,
      `<${EX}person_id>`,
    ])
    expect(pick(typed, `<${EX}Person>`)).toMatchObject({
      insertText: `<${EX}Person>`,
      startColumn: 8,
      endColumn: 35,
      declarePrefix: undefined,
    })
  })

  it('replaces an existing closing bracket instead of doubling it', () => {
    const typed = `${WHERE}?s a <http://example.org/hr#Pers|> .`
    expect(pick(typed, `<${EX}Person>`).endColumn).toBe(36)
  })

  it('accepts a name typed in IRI form', () => {
    expect(labels(WHERE + '?s a <pers|', TERMS)).toEqual([
      `<${EX}Person>`,
      `<${EX}PersonnelFile>`,
      `<${EX}person_id>`,
    ])
  })

  it('offers namespaces to drill into, most used first', () => {
    const namespaces = at(WHERE + '?s ?p <http://|').suggestions.filter(
      (s) => s.kind === 'namespace'
    )
    expect(namespaces.map((s) => s.label)).toEqual([`<${EX}`, `<${GEO}`, `<${GEO}city/`])
    expect(namespaces[0]).toMatchObject({
      insertText: `<${EX}`,
      detail: 'Namespace, 6 cached terms',
      retrigger: true,
    })
    // A namespace already typed in full is not offered again
    expect(labels(`${WHERE}?s ?p <${EX}|`, ['namespace'])).toEqual([])
  })

  it('offers nothing without a cache', () => {
    expect(at(WHERE + '?s a <http://|', false).suggestions).toEqual([])
  })
})

describe('complete: PREFIX declarations', () => {
  it('offers undeclared prefixes, the cache namespaces first', () => {
    const result = at(`PREFIX rdfs: <${RDFS}>\nPREFIX |`)
    expect(result.suggestions.map((s) => s.label)).toEqual([
      'hr:',
      'geo:',
      'city:',
      'rdf:',
      'foaf:',
    ])
    expect(result.suggestions[0]).toMatchObject({
      kind: 'prefix',
      insertText: `hr: <${EX}>`,
      description: `<${EX}>`,
      detail: '6 cached terms',
    })
    expect(result.suggestions[4].detail).toBe('Saved prefix')
  })

  it('filters by the name typed so far and replaces it', () => {
    expect(at('PREFIX fo|').suggestions).toMatchObject([
      {
        label: 'foaf:',
        insertText: 'foaf: <http://xmlns.com/foaf/0.1/>',
        startColumn: 8,
        endColumn: 10,
      },
    ])
    expect(at('PREFIX rdf:|').suggestions.map((s) => s.label)).toEqual(['rdf:', 'rdfs:'])
  })

  it('offers namespaces for a named prefix, its usual namespace first', () => {
    const result = at('PREFIX foaf: |')
    expect(result.suggestions.map((s) => s.label)).toEqual([
      '<http://xmlns.com/foaf/0.1/>',
      `<${EX}>`,
      `<${GEO}>`,
      `<${GEO}city/>`,
      '<http://www.w3.org/1999/02/22-rdf-syntax-ns#>',
      `<${RDFS}>`,
    ])
    expect(result.suggestions[1]).toMatchObject({ kind: 'namespace', detail: '6 cached terms' })
  })

  it('narrows namespaces by the IRI typed so far and skips declared ones', () => {
    expect(at(`PREFIX a: <${EX}>\nPREFIX g: <http://data|`).suggestions).toMatchObject([
      { label: `<${GEO}>`, startColumn: 11, endColumn: 23 },
      { label: `<${GEO}city/>` },
    ])
  })

  it('still offers saved prefixes without a cache', () => {
    expect(at('PREFIX |', false).suggestions.map((s) => s.label)).toEqual([
      'rdf:',
      'rdfs:',
      'foaf:',
    ])
  })
})

describe('complete: prefixes, variables and keywords', () => {
  it('offers prefixes to continue from, declaring undeclared ones', () => {
    const query = `PREFIX people: <${EX}>\n${WHERE}?s |`
    const prefixes = at(query).suggestions.filter((s) => s.kind === 'prefix')
    expect(prefixes.map((s) => s.label)).toEqual([
      'people:',
      'rdf:',
      'rdfs:',
      'foaf:',
      'geo:',
      'city:',
    ])
    expect(prefixes[0]).toMatchObject({ retrigger: true, declarePrefix: undefined })
    expect(prefixes[1]).toMatchObject({
      detail: 'Saved prefix',
      declarePrefix: { prefix: 'rdf', namespace: settingsPrefixes[0].namespace },
    })
    expect(labels(WHERE + '?s rd|', ['prefix'])).toEqual(['rdf:', 'rdfs:'])
  })

  it('completes variables already in the query, keeping the sigil typed', () => {
    const query = 'SELECT ?person $name WHERE { ?person ?p ?pe| }'
    expect(labels(query)).toEqual(['?name', '?p', '?person'])
    expect(at('SELECT $per| WHERE { ?person a ?x }').suggestions[0]).toMatchObject({
      label: '$person',
      kind: 'variable',
      startColumn: 8,
      endColumn: 12,
    })
    expect(labels('SELECT ?only|')).toEqual([])
  })

  it('offers keywords where statements start and functions in expressions', () => {
    expect(labels('SEL|', ['keyword'])).toContain('SELECT')
    expect(labels('SELECT (CO|', ['function'])).toContain('COUNT')
    expect(labels(WHERE + 'FIL|', ['keyword'])).toContain('FILTER')
    expect(labels(WHERE + 'FIL|', ['function'])).toEqual([])
    expect(labels(WHERE + 'FILTER(STR|', ['function'])).toContain('STRSTARTS')
    expect(pick('SELECT * WHERE {} LIM|', 'LIMIT')).toMatchObject({
      insertText: 'LIMIT ${1:10}',
      snippet: true,
    })
  })

  it('offers only `a` as a keyword in predicate position, and none in object position', () => {
    expect(labels(WHERE + '?s |', ['keyword'])).toEqual(['a'])
    expect(labels(WHERE + '?s ?p |', ['keyword', 'function'])).toEqual([])
  })

  it('offers nothing in comments and strings', () => {
    expect(at(WHERE + '# Per|').suggestions).toEqual([])
    expect(at(WHERE + '?s ?p "Per|').suggestions).toEqual([])
  })
})

describe('complete: large result sets', () => {
  it('flags an incomplete list so the editor asks again as typing narrows it', () => {
    const cache = sampleCache()
    cache.classes = Array.from({ length: 80 }, (_, i) => ({
      iri: `${EX}Thing${i}`,
      namespace: EX,
      localName: `Thing${i}`,
      type: 'class' as const,
    }))
    const big = buildOntologyIndex(cache)
    const run = (text: string) =>
      complete({ text, lineNumber: 1, column: text.length + 1, index: big, settingsPrefixes })
    expect(run('SELECT * WHERE { ?s a Thing').incomplete).toBe(true)
    expect(run('SELECT * WHERE { ?s a Thing7').incomplete).toBe(false)
    expect(run('SELECT * WHERE { ?s a hr:Thing').incomplete).toBe(true)
    expect(run(`SELECT * WHERE { ?s a <${EX}Thing`).incomplete).toBe(true)
  })
})
