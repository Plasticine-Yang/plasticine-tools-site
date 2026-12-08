export type JsonPrimitive = string | number | boolean | null
export type JsonObject = { [key: string]: JsonValue }
export type JsonArray = JsonValue[]
export type JsonValue = JsonPrimitive | JsonObject | JsonArray
export type JsonType = 'string' | 'number' | 'boolean' | 'null' | 'object' | 'array'
export type PathSegment = string | number

export type ParseResult =
  | { state: 'empty' }
  | { state: 'ok'; value: JsonValue }
  | { state: 'error'; message: string; line?: number; column?: number }

export function parseJson(text: string): ParseResult {
  if (!text.trim()) return { state: 'empty' }
  try {
    return { state: 'ok', value: JSON.parse(text) as JsonValue }
  } catch (err) {
    const message = err instanceof Error ? err.message : '无法解析 JSON'
    const posMatch = /position\s+(\d+)/i.exec(message)
    if (posMatch) {
      const offset = Number(posMatch[1])
      const slice = text.slice(0, offset)
      const lines = slice.split('\n')
      return {
        state: 'error',
        message,
        line: lines.length,
        column: lines[lines.length - 1].length + 1,
      }
    }
    const lineColMatch = /line\s+(\d+)\s+column\s+(\d+)/i.exec(message)
    if (lineColMatch) {
      return {
        state: 'error',
        message,
        line: Number(lineColMatch[1]),
        column: Number(lineColMatch[2]),
      }
    }
    return { state: 'error', message }
  }
}

export function getJsonType(value: JsonValue): JsonType {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  const t = typeof value
  if (t === 'string' || t === 'number' || t === 'boolean') return t
  return 'object'
}

export function sortKeysDeep(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(sortKeysDeep)
  if (value !== null && typeof value === 'object') {
    const out: JsonObject = {}
    for (const key of Object.keys(value).sort((a, b) => a.localeCompare(b))) {
      out[key] = sortKeysDeep(value[key])
    }
    return out
  }
  return value
}

export function countNodes(value: JsonValue): number {
  if (Array.isArray(value)) {
    let total = 1
    for (const item of value) total += countNodes(item)
    return total
  }
  if (value !== null && typeof value === 'object') {
    let total = 1
    for (const val of Object.values(value)) total += countNodes(val)
    return total
  }
  return 1
}

export function formatBytes(text: string): string {
  const bytes = new Blob([text]).size
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function pathToKey(path: PathSegment[]): string {
  return JSON.stringify(path)
}

export function formatJsonPath(path: PathSegment[]): string {
  if (path.length === 0) return '$'
  return (
    '$' +
    path
      .map((seg) => {
        if (typeof seg === 'number') return `[${seg}]`
        return /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(seg) ? `.${seg}` : `[${JSON.stringify(seg)}]`
      })
      .join('')
  )
}

export function setAtPath(root: JsonValue, path: PathSegment[], nextValue: JsonValue): JsonValue {
  if (path.length === 0) return nextValue
  const [head, ...rest] = path
  if (Array.isArray(root) && typeof head === 'number') {
    const clone = root.slice()
    clone[head] = setAtPath(root[head], rest, nextValue)
    return clone
  }
  if (root !== null && typeof root === 'object' && !Array.isArray(root) && typeof head === 'string') {
    return { ...root, [head]: setAtPath(root[head], rest, nextValue) }
  }
  return root
}

export function deleteAtPath(root: JsonValue, path: PathSegment[]): JsonValue {
  if (path.length === 0) return root
  const [head, ...rest] = path
  if (rest.length === 0) {
    if (Array.isArray(root) && typeof head === 'number') {
      return root.filter((_, idx) => idx !== head)
    }
    if (root !== null && typeof root === 'object' && !Array.isArray(root) && typeof head === 'string') {
      const clone: JsonObject = {}
      for (const [k, v] of Object.entries(root)) {
        if (k !== head) clone[k] = v
      }
      return clone
    }
    return root
  }
  if (Array.isArray(root) && typeof head === 'number') {
    const clone = root.slice()
    clone[head] = deleteAtPath(root[head], rest)
    return clone
  }
  if (root !== null && typeof root === 'object' && !Array.isArray(root) && typeof head === 'string') {
    return { ...root, [head]: deleteAtPath(root[head], rest) }
  }
  return root
}

export function renameKeyAtPath(
  root: JsonValue,
  parentPath: PathSegment[],
  oldKey: string,
  newKey: string,
): JsonValue {
  const trimmed = newKey
  if (oldKey === trimmed) return root

  const updateObj = (obj: JsonObject): JsonObject => {
    if (Object.prototype.hasOwnProperty.call(obj, trimmed)) return obj
    const next: JsonObject = {}
    for (const [k, v] of Object.entries(obj)) {
      next[k === oldKey ? trimmed : k] = v
    }
    return next
  }

  if (parentPath.length === 0) {
    if (root !== null && typeof root === 'object' && !Array.isArray(root)) {
      return updateObj(root)
    }
    return root
  }

  const [head, ...rest] = parentPath
  if (Array.isArray(root) && typeof head === 'number') {
    const clone = root.slice()
    clone[head] = renameKeyAtPath(root[head], rest, oldKey, trimmed)
    return clone
  }
  if (root !== null && typeof root === 'object' && !Array.isArray(root) && typeof head === 'string') {
    return { ...root, [head]: renameKeyAtPath(root[head], rest, oldKey, trimmed) }
  }
  return root
}

export function duplicateAtPath(root: JsonValue, path: PathSegment[]): JsonValue {
  if (path.length === 0) return root
  const parentPath = path.slice(0, -1)
  const last = path[path.length - 1]

  const updateContainer = (container: JsonValue): JsonValue => {
    if (Array.isArray(container) && typeof last === 'number') {
      const cloned = structuredClone(container[last])
      const next = container.slice()
      next.splice(last + 1, 0, cloned)
      return next
    }
    if (container !== null && typeof container === 'object' && !Array.isArray(container) && typeof last === 'string') {
      let candidate = `${last}_copy`
      let i = 2
      while (Object.prototype.hasOwnProperty.call(container, candidate)) {
        candidate = `${last}_copy${i++}`
      }
      const next: JsonObject = {}
      for (const [k, v] of Object.entries(container)) {
        next[k] = v
        if (k === last) {
          next[candidate] = structuredClone(v)
        }
      }
      return next
    }
    return container
  }

  if (parentPath.length === 0) return updateContainer(root)
  const target = getAtPath(root, parentPath)
  if (target === undefined) return root
  return setAtPath(root, parentPath, updateContainer(target))
}

export function getAtPath(root: JsonValue, path: PathSegment[]): JsonValue | undefined {
  let curr: JsonValue = root
  for (const seg of path) {
    if (Array.isArray(curr) && typeof seg === 'number') {
      curr = curr[seg]
    } else if (curr !== null && typeof curr === 'object' && !Array.isArray(curr) && typeof seg === 'string') {
      curr = curr[seg]
    } else {
      return undefined
    }
  }
  return curr
}

export function addChildAtPath(
  root: JsonValue,
  containerPath: PathSegment[],
  key: string | null,
  value: JsonValue,
): JsonValue {
  const container = getAtPath(root, containerPath)
  if (container === undefined) return root
  if (Array.isArray(container)) {
    return setAtPath(root, containerPath, [...container, value])
  }
  if (container !== null && typeof container === 'object') {
    const finalKey = (key ?? '').trim() || nextUniqueKey(container)
    return setAtPath(root, containerPath, { ...container, [finalKey]: value })
  }
  return root
}

export function nextUniqueKey(obj: JsonObject, base = 'key'): string {
  if (!Object.prototype.hasOwnProperty.call(obj, base)) return base
  let i = 1
  while (Object.prototype.hasOwnProperty.call(obj, `${base}${i}`)) i++
  return `${base}${i}`
}

export function defaultValueForType(type: JsonType): JsonValue {
  switch (type) {
    case 'string':
      return ''
    case 'number':
      return 0
    case 'boolean':
      return false
    case 'null':
      return null
    case 'object':
      return {}
    case 'array':
      return []
  }
}

export function convertToType(raw: string, type: JsonType): JsonValue {
  switch (type) {
    case 'string':
      return raw
    case 'number': {
      const n = Number(raw.trim())
      return Number.isFinite(n) ? n : 0
    }
    case 'boolean':
      return raw.trim().toLowerCase() === 'true' || raw.trim() === '1'
    case 'null':
      return null
    case 'object':
      return {}
    case 'array':
      return []
  }
}

const SECONDS_RE = /^\d{10}$/
const MILLIS_RE = /^\d{13}$/
const MILLIS_MIN = 946684800000 // 2000-01-01
const MILLIS_MAX = 4102444800000 // 2100-01-01

const CHINA_TIME = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

export function detectTimestamp(value: JsonValue): string | null {
  const str = typeof value === 'string' ? value : typeof value === 'number' ? String(value) : ''
  if (!str) return null
  const ms = MILLIS_RE.test(str) ? Number(str) : SECONDS_RE.test(str) ? Number(str) * 1000 : NaN
  if (!Number.isFinite(ms) || ms < MILLIS_MIN || ms >= MILLIS_MAX) return null
  const parts = CHINA_TIME.formatToParts(new Date(ms))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')}`
}
