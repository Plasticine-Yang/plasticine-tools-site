export type DomainProfile = {
  id: string
  alias: string
  domain: string
  enabled: boolean
}

/**
 * Normalize a user-entered domain: strip any scheme and trailing slashes.
 * e.g. "https://test.example.com/" -> "test.example.com"
 */
export function normalizeDomain(input: string): string {
  return input
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
    .replace(/\/+$/, '')
}

export type TransformResult =
  | { ok: true; value: string }
  | { ok: false; error: string }

/**
 * Replace the origin (scheme + host + port) of `raw` with `targetDomain`
 * while keeping the path, query string, and hash untouched.
 */
export function replaceOrigin(raw: string, targetDomain: string, keepScheme = true): TransformResult {
  const source = raw.trim()
  if (!source) return { ok: false, error: '链接为空' }

  const domain = normalizeDomain(targetDomain)
  if (!domain) return { ok: false, error: '目标域名为空' }

  let url: URL
  try {
    url = new URL(source)
  } catch {
    return { ok: false, error: '不是合法的 URL（需要包含 http:// 或 https://）' }
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, error: '只支持 http / https 链接' }
  }

  const scheme = keepScheme ? url.protocol.replace(':', '') : 'http'
  return { ok: true, value: `${scheme}://${domain}${url.pathname}${url.search}${url.hash}` }
}

export type ParsedSourceLine =
  | { kind: 'ok'; lineIndex: number; input: string }
  | { kind: 'error'; lineIndex: number; input: string; error: string }

export function parseSourceLines(input: string): ParsedSourceLine[] {
  const out: ParsedSourceLine[] = []
  input.split('\n').forEach((line, lineIndex) => {
    const trimmed = line.trim()
    if (!trimmed) return
    try {
      const url = new URL(trimmed)
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        out.push({ kind: 'error', lineIndex, input: trimmed, error: '只支持 http / https 链接' })
      } else {
        out.push({ kind: 'ok', lineIndex, input: trimmed })
      }
    } catch {
      out.push({
        kind: 'error',
        lineIndex,
        input: trimmed,
        error: '不是合法的 URL（需要包含 http:// 或 https://）',
      })
    }
  })
  return out
}

export type DomainGroupResult = {
  profile: DomainProfile
  normalizedDomain: string
  items: { lineIndex: number; input: string; output: string }[]
}

export function replaceOriginForProfiles(
  input: string,
  profiles: DomainProfile[],
  keepScheme = true,
): {
  groups: DomainGroupResult[]
  errors: Extract<ParsedSourceLine, { kind: 'error' }>[]
  sourceCount: number
} {
  const parsed = parseSourceLines(input)
  const validLines = parsed.filter((x): x is Extract<ParsedSourceLine, { kind: 'ok' }> => x.kind === 'ok')
  const errors = parsed.filter((x): x is Extract<ParsedSourceLine, { kind: 'error' }> => x.kind === 'error')

  const activeProfiles = profiles
    .filter((p) => p.enabled)
    .map((p) => ({ profile: p, normalizedDomain: normalizeDomain(p.domain) }))
    .filter((p) => Boolean(p.normalizedDomain))

  const groups: DomainGroupResult[] = activeProfiles.map(({ profile, normalizedDomain }) => ({
    profile,
    normalizedDomain,
    items: validLines.flatMap((line) => {
      const res = replaceOrigin(line.input, normalizedDomain, keepScheme)
      return res.ok ? [{ lineIndex: line.lineIndex, input: line.input, output: res.value }] : []
    }),
  }))

  return { groups, errors, sourceCount: parsed.length }
}
