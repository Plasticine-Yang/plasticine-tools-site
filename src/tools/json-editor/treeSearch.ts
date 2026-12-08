import { appendPathKey, ROOT_PATH_KEY } from './jsonUtils'
import type { JsonValue, PathSegment } from './jsonUtils'

export type SearchScope = 'all' | 'key' | 'value'

export type TreeSearchOptions = {
  caseSensitive: boolean
  wholeWord: boolean
  regex: boolean
  scope: SearchScope
}

export type TreeMatchItem = {
  pathKey: string
  path: PathSegment[]
  matchedKey: boolean
  matchedValue: boolean
}

export type TreeSearchResult =
  | { ok: false; error: string }
  | {
      ok: true
      order: TreeMatchItem[]
      byKey: Map<string, TreeMatchItem>
      ancestors: Set<string>
      matcher: RegExp
    }

function escapeRegExp(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const WORD_CHAR_RE = /[\p{L}\p{N}_]/u

function buildWholeWordPattern(pattern: string, rawQuery: string, isRegex: boolean): string {
  const inner = isRegex ? `(?:${pattern})` : pattern
  if (isRegex) {
    return `(?<![\\p{L}\\p{N}_])${inner}(?![\\p{L}\\p{N}_])`
  }
  const firstChar = Array.from(rawQuery)[0] ?? ''
  const lastChar = Array.from(rawQuery).at(-1) ?? ''
  const left = WORD_CHAR_RE.test(firstChar) ? '(?<![\\p{L}\\p{N}_])' : ''
  const right = WORD_CHAR_RE.test(lastChar) ? '(?![\\p{L}\\p{N}_])' : ''
  return `${left}${inner}${right}`
}

export function compileSearchMatcher(
  query: string,
  options: Pick<TreeSearchOptions, 'caseSensitive' | 'wholeWord' | 'regex'>,
): { ok: true; matcher: RegExp } | { ok: false; error: string } {
  const basePattern = options.regex ? query : escapeRegExp(query)
  const pattern = options.wholeWord
    ? buildWholeWordPattern(basePattern, query, options.regex)
    : basePattern
  const flags = options.caseSensitive ? 'gu' : 'giu'

  try {
    return { ok: true, matcher: new RegExp(pattern, flags) }
  } catch (err) {
    // Fallback without unicode flag if a user regex has harmless non-unicode escapes like \-
    if (options.regex && !options.wholeWord) {
      try {
        return { ok: true, matcher: new RegExp(pattern, options.caseSensitive ? 'g' : 'gi') }
      } catch (fallbackErr) {
        return {
          ok: false,
          error: fallbackErr instanceof Error ? fallbackErr.message : '正则表达式有误',
        }
      }
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : '正则表达式有误',
    }
  }
}

function testText(matcher: RegExp, text: string): boolean {
  matcher.lastIndex = 0
  return matcher.test(text)
}

export function searchJsonTree(
  value: JsonValue,
  rawQuery: string,
  options: TreeSearchOptions,
): TreeSearchResult | null {
  const query = options.regex ? rawQuery : rawQuery.trim()
  if (!query) return null

  const compiled = compileSearchMatcher(query, options)
  if (!compiled.ok) return compiled

  const { matcher } = compiled
  const order: TreeMatchItem[] = []
  const byKey = new Map<string, TreeMatchItem>()
  const ancestors = new Set<string>()

  const walk = (node: JsonValue, path: PathSegment[], key: string): boolean => {
    const lastSeg = path.length > 0 ? path[path.length - 1] : null

    const matchedKey =
      options.scope !== 'value' && typeof lastSeg === 'string' && testText(matcher, lastSeg)

    let matchedValue = false
    if (options.scope !== 'key') {
      if (node === null) {
        matchedValue = testText(matcher, 'null')
      } else if (typeof node !== 'object') {
        matchedValue = testText(matcher, String(node))
      }
    }

    const hit = matchedKey || matchedValue
    if (hit) {
      const item: TreeMatchItem = { pathKey: key, path, matchedKey, matchedValue }
      order.push(item)
      byKey.set(key, item)
    }

    let childHit = false
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        if (walk(node[i], [...path, i], appendPathKey(key, i))) childHit = true
      }
    } else if (node !== null && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        if (walk(v, [...path, k], appendPathKey(key, k))) childHit = true
      }
    }

    if (childHit) ancestors.add(key)
    return hit || childHit
  }

  walk(value, [], ROOT_PATH_KEY)
  return { ok: true, order, byKey, ancestors, matcher }
}

export type TextSegment = { text: string; hit: boolean }

/** Splits `text` into matched and unmatched segments safely (guards against zero-length regex matches). */
export function splitHighlightSegments(text: string, matcher: RegExp): TextSegment[] {
  const re = new RegExp(matcher.source, matcher.flags.includes('g') ? matcher.flags : `${matcher.flags}g`)
  const segments: TextSegment[] = []
  let lastIndex = 0
  let guard = 0

  while (guard < 500) {
    guard += 1
    const match = re.exec(text)
    if (!match) break
    const start = match.index
    const len = match[0].length

    if (len === 0) {
      re.lastIndex = start + 1
      if (re.lastIndex > text.length) break
      continue
    }

    if (start > lastIndex) {
      segments.push({ text: text.slice(lastIndex, start), hit: false })
    }
    segments.push({ text: match[0], hit: true })
    lastIndex = start + len
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), hit: false })
  }
  return segments.length > 0 ? segments : [{ text, hit: false }]
}
