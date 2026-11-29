import { describe, it, expect } from 'vitest'
import {
  positionInQuery,
  stripCommentsAndStrings,
  tokenAtCursor,
  variablesIn,
} from '../cursorContext'

/** Token at the `|` marker in a line. */
function at(marked: string) {
  const column = marked.indexOf('|') + 1
  return tokenAtCursor(marked.replace('|', ''), column)
}

describe('tokenAtCursor', () => {
  it('reads a bare word and extends over the rest of it', () => {
    expect(at('  ?s a Per|')).toEqual({ kind: 'word', text: 'Per', startColumn: 8, endColumn: 11 })
    expect(at('SEL|ECT')).toEqual({ kind: 'word', text: 'SEL', startColumn: 1, endColumn: 7 })
    expect(at('?s ?p |')).toEqual({ kind: 'word', text: '', startColumn: 7, endColumn: 7 })
  })

  it('reads a prefixed name as one token, including an empty local part', () => {
    expect(at('?s rdfs:lab|')).toEqual({
      kind: 'prefixed',
      prefix: 'rdfs',
      local: 'lab',
      startColumn: 4,
      endColumn: 12,
    })
    expect(at('?s ex:|')).toMatchObject({
      kind: 'prefixed',
      prefix: 'ex',
      local: '',
      startColumn: 4,
    })
    expect(at('?s :loc|al')).toMatchObject({
      kind: 'prefixed',
      prefix: '',
      local: 'loc',
      endColumn: 10,
    })
    expect(at('?s my-ns:a.b|')).toMatchObject({ prefix: 'my-ns', local: 'a.b' })
  })

  it('reads an IRI from its opening bracket and through an existing closing one', () => {
    expect(at('?s <http://ex.org/hr#Pe|')).toEqual({
      kind: 'iri',
      text: 'http://ex.org/hr#Pe',
      startColumn: 4,
      endColumn: 24,
    })
    expect(at('?s <http://ex|.org/x> .')).toMatchObject({
      kind: 'iri',
      text: 'http://ex',
      endColumn: 21,
    })
    expect(at('<|')).toMatchObject({ kind: 'iri', text: '', startColumn: 1 })
    expect(at('"x"^^<http://www.w3.org/2001/XMLSchema#in|')).toMatchObject({ kind: 'iri' })
  })

  it('does not mistake comparisons for IRIs', () => {
    expect(at('FILTER(?a < ?b|')).toMatchObject({ kind: 'variable', text: 'b' })
    expect(at('FILTER(?a <= 5 && ?c|')).toMatchObject({ kind: 'variable', text: 'c' })
    expect(at('FILTER(?a <5 && na|')).toMatchObject({ kind: 'word', text: 'na' })
    expect(at('FILTER(?a<?b && na|')).toMatchObject({ kind: 'word', text: 'na' })
  })

  it('reads variables with either sigil', () => {
    expect(at('SELECT ?per|')).toEqual({
      kind: 'variable',
      text: 'per',
      startColumn: 8,
      endColumn: 12,
    })
    expect(at('SELECT $|')).toMatchObject({ kind: 'variable', text: '' })
  })

  it('offers nothing inside comments and strings', () => {
    expect(at('?s ?p ?o . # note Per|')).toEqual({ kind: 'none' })
    expect(at('FILTER(?x = "Per|")')).toEqual({ kind: 'none' })
    expect(at("FILTER(?x = 'it\\'s Per|")).toEqual({ kind: 'none' })
    expect(at('BIND("""multi "quoted" Per|')).toEqual({ kind: 'none' })
  })

  it('resumes after closed strings and IRIs, and treats # in an IRI as part of it', () => {
    expect(at('?s <http://ex.org/a#b> ex:na|')).toMatchObject({ kind: 'prefixed', local: 'na' })
    expect(at('FILTER(?x = "a # b") Per|')).toMatchObject({ kind: 'word', text: 'Per' })
    expect(at('BIND("""a""" AS ?x) Pe|')).toMatchObject({ kind: 'word', text: 'Pe' })
  })
})

describe('stripCommentsAndStrings', () => {
  it('drops comments, blanks strings and keeps IRIs whole', () => {
    expect(stripCommentsAndStrings('?s <http://e/x#y> "a . b" . # c\n?t')).toBe(
      '?s <http://e/x#y> "" . \n?t'
    )
    expect(stripCommentsAndStrings("'a\\'b' ?x <unclosed")).toBe('"" ?x <unclosed')
  })
})

describe('positionInQuery', () => {
  const where = 'SELECT * WHERE {\n  '

  it('recognises the parts of a PREFIX declaration', () => {
    expect(positionInQuery('PREFIX ')).toEqual({ kind: 'prefix-name' })
    expect(positionInQuery('PREFIX a: <http://a/>\n  prefix ')).toEqual({ kind: 'prefix-name' })
    expect(positionInQuery('PREFIX ex: ')).toEqual({ kind: 'prefix-iri', prefix: 'ex' })
    expect(positionInQuery('PREFIX ex:')).toEqual({ kind: 'prefix-iri', prefix: 'ex' })
    expect(positionInQuery('PREFIX : ')).toEqual({ kind: 'prefix-iri', prefix: '' })
  })

  it('walks subject, predicate and object across lines', () => {
    expect(positionInQuery(where)).toEqual({ kind: 'subject' })
    expect(positionInQuery(where + '?s ')).toEqual({ kind: 'predicate' })
    expect(positionInQuery(where + '?s\n    ex:p ')).toEqual({ kind: 'object', afterType: false })
    expect(positionInQuery(where + '?s ex:p ?o .\n  ')).toEqual({ kind: 'subject' })
    expect(positionInQuery(where + '?s ex:p ?o . ?t ')).toEqual({ kind: 'predicate' })
  })

  it('knows that only classes follow a type predicate', () => {
    expect(positionInQuery(where + '?s a ')).toEqual({ kind: 'object', afterType: true })
    expect(positionInQuery(where + '?s rdf:type ')).toEqual({ kind: 'object', afterType: true })
    expect(
      positionInQuery(where + '?s <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> ')
    ).toEqual({ kind: 'object', afterType: true })
  })

  it('follows ; and , lists', () => {
    expect(positionInQuery(where + '?s a ex:P ;\n    ')).toEqual({ kind: 'predicate' })
    expect(positionInQuery(where + '?s a ex:P ; ex:q ')).toEqual({
      kind: 'object',
      afterType: false,
    })
    expect(positionInQuery(where + '?s a ex:P ; a ')).toEqual({ kind: 'object', afterType: true })
    expect(positionInQuery(where + '?s ex:p ?a , ')).toEqual({ kind: 'object', afterType: false })
  })

  it('is not fooled by punctuation inside IRIs, strings, numbers and comments', () => {
    expect(positionInQuery(where + '?s <http://e.org/a;b#c> ')).toEqual({
      kind: 'object',
      afterType: false,
    })
    expect(positionInQuery(where + '?s ex:p "a . b ; c" ; ')).toEqual({ kind: 'predicate' })
    expect(positionInQuery(where + '?s ex:p 1.5 ; ')).toEqual({ kind: 'predicate' })
    expect(positionInQuery(where + '?s ex:a.b ')).toEqual({ kind: 'object', afterType: false })
    expect(positionInQuery(where + '# { ?x ?y\n  ?s ')).toEqual({ kind: 'predicate' })
  })

  it('treats nested groups as fresh patterns', () => {
    expect(positionInQuery(where + '?s ?p ?o . OPTIONAL { ')).toEqual({ kind: 'subject' })
    expect(positionInQuery(where + '{ ?a ?b ?c } UNION { ?s ')).toEqual({ kind: 'predicate' })
    expect(positionInQuery(where + 'OPTIONAL { ?a ?b ?c }\n  ')).toEqual({ kind: 'subject' })
  })

  it('reports free-form positions outside triple patterns', () => {
    expect(positionInQuery('SELECT ')).toEqual({ kind: 'other' })
    expect(positionInQuery('')).toEqual({ kind: 'other' })
    expect(positionInQuery(where + 'FILTER(?x = ')).toEqual({ kind: 'other' })
    expect(positionInQuery(where + 'FILTER ')).toEqual({ kind: 'other' })
    expect(positionInQuery(where + 'BIND(STR(?a) AS ')).toEqual({ kind: 'other' })
    expect(positionInQuery(where + 'GRAPH ')).toEqual({ kind: 'other' })
    expect(positionInQuery(where + '?s ?p ?o }\nORDER BY ')).toEqual({ kind: 'other' })
  })
})

describe('variablesIn', () => {
  it('lists each variable once and ignores comments and strings', () => {
    expect(variablesIn('SELECT ?a $b WHERE { ?a ?p "?no" } # ?nope')).toEqual(['a', 'b', 'p'])
  })
})
