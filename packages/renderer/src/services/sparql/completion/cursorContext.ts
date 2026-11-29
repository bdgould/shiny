/**
 * Works out what the user is typing at the cursor and where in the query it sits.
 * Everything here is plain text analysis, so it can be tested without Monaco.
 * Columns are 1-based and end-exclusive, matching Monaco ranges.
 */

export type CursorToken =
  /** Inside a comment or string literal: nothing to complete */
  | { kind: 'none' }
  /** An IRI being typed after `<`; `text` excludes the bracket */
  | { kind: 'iri'; text: string; startColumn: number; endColumn: number }
  /** A prefixed name such as `rdfs:lab`; `local` is what follows the colon */
  | { kind: 'prefixed'; prefix: string; local: string; startColumn: number; endColumn: number }
  /** A variable such as `?per`; `text` excludes the sigil */
  | { kind: 'variable'; text: string; startColumn: number; endColumn: number }
  /** A bare word, possibly empty */
  | { kind: 'word'; text: string; startColumn: number; endColumn: number }

/** Where the cursor sits in the query's structure */
export type QueryPosition =
  | { kind: 'prefix-name' }
  | { kind: 'prefix-iri'; prefix: string }
  | { kind: 'subject' }
  | { kind: 'predicate' }
  /** `afterType` is true directly after `a` or `rdf:type`, where only classes fit */
  | { kind: 'object'; afterType: boolean }
  /** Expressions, SELECT clauses and anywhere else terms are free-form */
  | { kind: 'other' }

const IRI_CHAR = /[^\s<>"{}|^`\\]/
const NAME_CHAR = /[\w-]/
const RDF_TYPE_IRI = '<http://www.w3.org/1999/02/22-rdf-syntax-ns#type>'

/** Keywords that open a statement which is not a plain triple pattern */
const NON_TRIPLE_KEYWORDS = new Set([
  'FILTER',
  'BIND',
  'VALUES',
  'GRAPH',
  'SERVICE',
  'OPTIONAL',
  'MINUS',
  'UNION',
  'SELECT',
  'CONSTRUCT',
  'DESCRIBE',
  'ASK',
  'ORDER',
  'GROUP',
  'HAVING',
  'LIMIT',
  'OFFSET',
])

/** True when `<` at `index` opens an IRI rather than a less-than comparison. */
function startsIri(text: string, index: number): boolean {
  const before = index === 0 ? ' ' : text[index - 1]
  if (!/[\s(,^{.;]/.test(before)) return false
  const after = text[index + 1]
  // `< 5`, `<= 5`, `<?x` and `<5` are comparisons; an IRI may be empty so far
  return after === undefined || (IRI_CHAR.test(after) && !/[=?$\d]/.test(after))
}

interface Scan {
  /** Region the scan stopped in */
  state: 'code' | 'string' | 'comment' | 'iri'
  /** 0-based index of the `<` when `state` is `iri` */
  iriStart: number
}

/** Walks `text` left to right and reports the lexical region its end falls in. */
function scanRegion(text: string): Scan {
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === '#') return { state: 'comment', iriStart: -1 }
    if (ch === '"' || ch === "'") {
      const triple = text.startsWith(ch.repeat(3), i)
      const quote = triple ? ch.repeat(3) : ch
      i += quote.length
      let closed = false
      while (i < text.length) {
        if (text[i] === '\\') i += 2
        else if (text.startsWith(quote, i)) {
          i += quote.length
          closed = true
          break
        } else i += 1
      }
      if (!closed) return { state: 'string', iriStart: -1 }
      continue
    }
    if (ch === '<' && startsIri(text, i)) {
      const start = i
      i += 1
      while (i < text.length && IRI_CHAR.test(text[i])) i += 1
      if (i >= text.length) return { state: 'iri', iriStart: start }
      if (text[i] === '>') i += 1
      continue
    }
    i += 1
  }
  return { state: 'code', iriStart: -1 }
}

/**
 * The token under the cursor on a single line.
 * @param line the full text of the cursor's line
 * @param column 1-based cursor column
 */
export function tokenAtCursor(line: string, column: number): CursorToken {
  const before = line.slice(0, column - 1)
  const after = line.slice(column - 1)
  const scan = scanRegion(before)

  if (scan.state === 'comment' || scan.state === 'string') return { kind: 'none' }

  if (scan.state === 'iri') {
    // Replace through the closing bracket when one already follows the cursor
    const rest = /^[^\s<>"{}|^`\\]*>?/.exec(after)?.[0] ?? ''
    return {
      kind: 'iri',
      text: before.slice(scan.iriStart + 1),
      startColumn: scan.iriStart + 1,
      endColumn: column + rest.length,
    }
  }

  let tailLength = 0
  while (tailLength < after.length && NAME_CHAR.test(after[tailLength])) tailLength += 1
  const endColumn = column + tailLength

  const variable = /[?$](\w*)$/.exec(before)
  if (variable) {
    return {
      kind: 'variable',
      text: variable[1],
      startColumn: column - variable[0].length,
      endColumn,
    }
  }

  const prefixed = /(?:^|[^\w:.-])([A-Za-z][\w-]*)?:([\w.%-]*)$/.exec(before)
  if (prefixed) {
    const prefix = prefixed[1] ?? ''
    const local = prefixed[2]
    return {
      kind: 'prefixed',
      prefix,
      local,
      startColumn: column - (prefix.length + 1 + local.length),
      endColumn,
    }
  }

  const word = /[A-Za-z_][\w-]*$/.exec(before)?.[0] ?? ''
  return { kind: 'word', text: word, startColumn: column - word.length, endColumn }
}

/** Removes comments and blanks out string contents so structure can be scanned safely. */
export function stripCommentsAndStrings(text: string): string {
  let out = ''
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === '#') {
      while (i < text.length && text[i] !== '\n') i += 1
      continue
    }
    if (ch === '"' || ch === "'") {
      const triple = text.startsWith(ch.repeat(3), i)
      const quote = triple ? ch.repeat(3) : ch
      i += quote.length
      while (i < text.length && !text.startsWith(quote, i)) i += text[i] === '\\' ? 2 : 1
      i += quote.length
      out += '""'
      continue
    }
    if (ch === '<' && startsIri(text, i)) {
      // Copy IRIs whole: they may contain `#`, `.` and `;`
      let end = i + 1
      while (end < text.length && IRI_CHAR.test(text[end])) end += 1
      if (text[end] === '>') end += 1
      out += text.slice(i, end)
      i = end
      continue
    }
    out += ch
    i += 1
  }
  return out
}

/**
 * Classifies the cursor's position from the text that precedes the token being typed.
 * @param textBeforeToken the whole query up to where the current token starts
 */
export function positionInQuery(textBeforeToken: string): QueryPosition {
  const lineStart = textBeforeToken.lastIndexOf('\n') + 1
  const line = textBeforeToken.slice(lineStart)
  if (/^\s*PREFIX\s+$/i.test(line)) return { kind: 'prefix-name' }
  const declaration = /^\s*PREFIX\s+([A-Za-z][\w-]*)?:\s*$/i.exec(line)
  if (declaration) return { kind: 'prefix-iri', prefix: declaration[1] ?? '' }

  const code = stripCommentsAndStrings(textBeforeToken)

  // Find the innermost open group and whether we are inside parentheses
  let braceDepth = 0
  let parenDepth = 0
  let statementStart = 0
  for (let i = 0; i < code.length; i++) {
    const ch = code[i]
    if (ch === '<' && startsIri(code, i)) {
      while (i < code.length && code[i] !== '>' && !/\s/.test(code[i])) i += 1
      continue
    }
    if (ch === '{') {
      braceDepth += 1
      parenDepth = 0
      statementStart = i + 1
    } else if (ch === '}') {
      braceDepth -= 1
      parenDepth = 0
      statementStart = i + 1
    } else if (ch === '(') parenDepth += 1
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1)
    else if (ch === '.' && parenDepth === 0) {
      // A full stop ends a statement only when whitespace or the end follows it;
      // the dots in `ex:a.b` and `1.5` are part of a term
      const next = code[i + 1]
      if (next === undefined || /[\s}]/.test(next)) statementStart = i + 1
    }
  }

  if (braceDepth <= 0 || parenDepth > 0) return { kind: 'other' }

  // IRIs can contain `;` and `,`, so reduce each to a plain token before splitting on them
  const statement = code
    .slice(statementStart)
    .split(RDF_TYPE_IRI)
    .join('rdf:type')
    .replace(/<[^\s<>]*>/g, '<iri>')
  const terms = statement.split(/\s+/).filter(Boolean)
  if (terms.length > 0 && NON_TRIPLE_KEYWORDS.has(terms[0].toUpperCase())) return { kind: 'other' }

  // `;` starts a new predicate for the same subject, `,` a new object for the same predicate
  const lastSemicolon = statement.lastIndexOf(';')
  const lastComma = statement.lastIndexOf(',')
  if (lastComma > lastSemicolon) return { kind: 'object', afterType: false }

  const segment = lastSemicolon >= 0 ? statement.slice(lastSemicolon + 1) : statement
  const segmentTerms = segment.split(/\s+/).filter(Boolean)
  const count = segmentTerms.length + (lastSemicolon >= 0 ? 1 : 0)

  if (count === 0) return { kind: 'subject' }
  if (count === 1) return { kind: 'predicate' }
  const previous = segmentTerms[segmentTerms.length - 1]
  const afterType = previous === 'a' || previous === 'rdf:type'
  return { kind: 'object', afterType }
}

/** Distinct variable names used in a query, without their sigil. */
export function variablesIn(text: string): string[] {
  const names = new Set<string>()
  for (const match of stripCommentsAndStrings(text).matchAll(/[?$]([A-Za-z_]\w*)/g)) {
    names.add(match[1])
  }
  return [...names]
}
