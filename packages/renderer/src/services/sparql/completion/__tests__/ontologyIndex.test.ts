import { describe, it, expect } from 'vitest'
import { buildOntologyIndex, searchIndex } from '../ontologyIndex'
import { EX, GEO, sampleCache } from './fixtures'

const index = buildOntologyIndex(sampleCache(42))
const names = (query: string, extra: object = {}) =>
  searchIndex(index, { query, mode: 'name', limit: 50, ...extra }).matches.map(
    (m) => m.item.localName
  )

describe('buildOntologyIndex', () => {
  it('indexes every element and counts namespaces, most used first', () => {
    expect(index.version).toBe(42)
    expect(index.elements).toHaveLength(9)
    expect([...index.namespaces]).toEqual([
      [EX, 6],
      [GEO, 2],
      [GEO + 'city/', 1],
    ])
  })

  it('derives namespace and local name when the cache omitted them', () => {
    const york = index.elements.find((e) => e.iri.endsWith('New(York)'))
    expect(york).toMatchObject({ namespace: GEO + 'city/', localName: 'New(York)', label: '' })
  })
})

describe('searchIndex by name', () => {
  it('ranks exact, then prefix, then word-start, then substring matches', () => {
    expect(names('person')).toEqual(['Person', 'person_id', 'PersonnelFile'])
    // `name` starts a camelCase word in firstName and matches the label "given name"
    expect(names('name')).toEqual(['firstName'])
    expect(names('id')).toEqual(['person_id'])
    expect(names('ile')).toEqual(['PersonnelFile'])
  })

  it('matches labels as well as local names', () => {
    expect(names('given')).toEqual(['firstName'])
    expect(names('alice smith')).toEqual(['alice'])
    expect(names('smith')).toEqual(['alice'])
    expect(names('located')).toEqual(['locatedIn'])
    expect(names('zzz')).toEqual([])
  })

  it('returns everything for an empty query, shortest names first', () => {
    expect(names('')).toHaveLength(9)
    expect(names('')[0]).toBe('alice')
  })

  it('puts types that fit the position first without hiding the rest', () => {
    expect(names('per', { preferred: ['property'] })).toEqual([
      'person_id',
      'Person',
      'PersonnelFile',
    ])
    expect(names('', { preferred: ['class'] }).slice(0, 3)).toEqual([
      'Place',
      'Person',
      'PersonnelFile',
    ])
  })

  it('restricts to a namespace', () => {
    expect(names('', { namespace: GEO })).toEqual(['Place', 'locatedIn'])
    expect(names('p', { namespace: GEO })).toEqual(['Place'])
  })

  it('reports truncation', () => {
    const result = searchIndex(index, { query: '', mode: 'name', limit: 2 })
    expect(result.matches).toHaveLength(2)
    expect(result.truncated).toBe(true)
    expect(searchIndex(index, { query: 'alice', mode: 'name', limit: 2 }).truncated).toBe(false)
  })
})

describe('searchIndex by IRI', () => {
  const iris = (query: string) =>
    searchIndex(index, { query, mode: 'iri', limit: 50 }).matches.map((m) => m.item.localName)

  it('matches the start of an IRI', () => {
    expect(iris('http://data.acme.com/geo/')).toEqual(['Place', 'locatedIn', 'New(York)'])
    // Matching ignores case, as IRIs are rarely typed with care for it
    expect(iris(EX + 'Pers')).toEqual(['Person', 'person_id', 'PersonnelFile'])
  })

  it('treats a fragment without IRI punctuation as a name', () => {
    expect(iris('pers')).toEqual(['Person', 'person_id', 'PersonnelFile'])
    expect(iris('given')).toEqual(['firstName'])
  })

  it('falls back to a substring of the IRI, and lists all for an empty query', () => {
    expect(iris('acme.com')).toEqual(['Place', 'locatedIn', 'New(York)'])
    expect(iris('example.org/hr#first')).toEqual(['firstName'])
    expect(iris('')).toHaveLength(9)
    expect(iris('http://nowhere/')).toEqual([])
  })
})
