import { appendPathKey, getJsonType, ROOT_PATH_KEY } from './jsonUtils'
import type { JsonObject, JsonType, JsonValue, PathSegment } from './jsonUtils'

export type TreeEditingAnchor =
  | { kind: 'key' | 'value'; pathKey: string }
  | { kind: 'add'; pathKey: string; isArray: boolean }
  | { kind: 'insert'; pathKey: string; position: 'before' | 'after'; parentIsArray: boolean }
  | null

export type FlatNodeRow = {
  kind: 'node'
  rowKey: string
  pathKey: string
  path: PathSegment[]
  label: string | number | null
  nodeValue: JsonValue
  type: JsonType
  isContainer: boolean
  isCollapsed: boolean
  childCount: number
  depth: number
  siblingIndex: number
  siblingCount: number
  parentIsArray: boolean
}

export type FlatInlineAddRow = {
  kind: 'inline-add'
  rowKey: string
  containerPathKey: string
  containerPath: PathSegment[]
  isArray: boolean
  depth: number
}

export type FlatComposerRow = {
  kind: 'composer'
  rowKey: string
  composerKind: 'add' | 'insert-before' | 'insert-after'
  depth: number
  isArray: boolean
  labelHint?: string
}

export type FlatTreeRow = FlatNodeRow | FlatInlineAddRow | FlatComposerRow

export type FlattenedTree = {
  rows: FlatTreeRow[]
  indexByPathKey: Map<string, number>
  editingRowIndex: number
}

export function flattenJsonTree(
  rootValue: JsonValue,
  collapsed: Set<string>,
  searchAncestors: Set<string> | null,
  editing: TreeEditingAnchor,
): FlattenedTree {
  const rows: FlatTreeRow[] = []
  const indexByPathKey = new Map<string, number>()
  let editingRowIndex = -1

  const walk = (
    nodeValue: JsonValue,
    path: PathSegment[],
    pKey: string,
    label: string | number | null,
    depth: number,
    siblingIndex: number,
    siblingCount: number,
    parentIsArray: boolean,
  ) => {
    const type = getJsonType(nodeValue)
    const isContainer = type === 'object' || type === 'array'
    const isArray = Array.isArray(nodeValue)
    const isCollapsed = searchAncestors
      ? !searchAncestors.has(pKey) && collapsed.has(pKey)
      : collapsed.has(pKey)

    if (editing?.kind === 'insert' && editing.pathKey === pKey && editing.position === 'before') {
      editingRowIndex = rows.length
      rows.push({
        kind: 'composer',
        rowKey: `cb:${pKey}`,
        composerKind: 'insert-before',
        depth,
        isArray: editing.parentIsArray,
        labelHint: '前插',
      })
    }

    const childCount = isContainer
      ? isArray
        ? nodeValue.length
        : Object.keys(nodeValue as JsonObject).length
      : 0

    const nodeIdx = rows.length
    indexByPathKey.set(pKey, nodeIdx)
    if ((editing?.kind === 'key' || editing?.kind === 'value') && editing.pathKey === pKey) {
      editingRowIndex = nodeIdx
    }

    rows.push({
      kind: 'node',
      rowKey: `n:${pKey}`,
      pathKey: pKey,
      path,
      label,
      nodeValue,
      type,
      isContainer,
      isCollapsed,
      childCount,
      depth,
      siblingIndex,
      siblingCount,
      parentIsArray,
    })

    if (isContainer && !isCollapsed) {
      if (isArray) {
        const len = nodeValue.length
        for (let i = 0; i < len; i++) {
          walk(nodeValue[i], [...path, i], appendPathKey(pKey, i), i, depth + 1, i, len, true)
        }
      } else {
        const entries = Object.entries(nodeValue as JsonObject)
        const len = entries.length
        for (let i = 0; i < len; i++) {
          const [k, v] = entries[i]
          walk(v, [...path, k], appendPathKey(pKey, k), k, depth + 1, i, len, false)
        }
      }

      if (editing?.kind === 'add' && editing.pathKey === pKey) {
        editingRowIndex = rows.length
        rows.push({
          kind: 'composer',
          rowKey: `ca:${pKey}`,
          composerKind: 'add',
          depth: depth + 1,
          isArray: editing.isArray,
        })
      } else {
        rows.push({
          kind: 'inline-add',
          rowKey: `a:${pKey}`,
          containerPathKey: pKey,
          containerPath: path,
          isArray,
          depth: depth + 1,
        })
      }
    }

    if (editing?.kind === 'insert' && editing.pathKey === pKey && editing.position === 'after') {
      editingRowIndex = rows.length
      rows.push({
        kind: 'composer',
        rowKey: `caft:${pKey}`,
        composerKind: 'insert-after',
        depth,
        isArray: editing.parentIsArray,
        labelHint: '后插',
      })
    }
  }

  walk(rootValue, [], ROOT_PATH_KEY, null, 0, 0, 1, false)
  return { rows, indexByPathKey, editingRowIndex }
}

export function collectAllContainerKeys(
  value: JsonValue,
  pKey = ROOT_PATH_KEY,
  out = new Set<string>(),
): Set<string> {
  if (Array.isArray(value)) {
    out.add(pKey)
    for (let i = 0; i < value.length; i++) {
      collectAllContainerKeys(value[i], appendPathKey(pKey, i), out)
    }
  } else if (value !== null && typeof value === 'object') {
    out.add(pKey)
    for (const [k, v] of Object.entries(value)) {
      collectAllContainerKeys(v, appendPathKey(pKey, k), out)
    }
  }
  return out
}
