import { useEffect, useMemo, useRef, useState } from 'react'
import Icon from '../../components/Icon'
import { toast } from '../../components/Toast'
import { useCopy } from '../../lib/useCopy'
import {
  addChildAtPath,
  convertToType,
  defaultValueForType,
  deleteAtPath,
  detectTimestamp,
  duplicateAtPath,
  formatJsonPath,
  getJsonType,
  pathToKey,
  renameKeyAtPath,
  setAtPath,
} from './jsonUtils'
import type { JsonArray, JsonObject, JsonType, JsonValue, PathSegment } from './jsonUtils'

type Props = {
  value: JsonValue
  onChange: (next: JsonValue) => void
}

type EditingState =
  | { kind: 'key'; pathKey: string; parentPath: PathSegment[]; oldKey: string; draft: string }
  | { kind: 'value'; pathKey: string; path: PathSegment[]; type: JsonType; draft: string }
  | { kind: 'add'; pathKey: string; containerPath: PathSegment[]; isArray: boolean; keyDraft: string; type: JsonType; valueDraft: string }
  | null

const TYPE_OPTIONS: { value: JsonType; label: string }[] = [
  { value: 'string', label: 'str' },
  { value: 'number', label: 'num' },
  { value: 'boolean', label: 'bool' },
  { value: 'null', label: 'null' },
  { value: 'object', label: '{}' },
  { value: 'array', label: '[]' },
]

function collectAllContainerKeys(value: JsonValue, path: PathSegment[] = [], out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    out.add(pathToKey(path))
    value.forEach((item, index) => collectAllContainerKeys(item, [...path, index], out))
  } else if (value !== null && typeof value === 'object') {
    out.add(pathToKey(path))
    for (const [k, v] of Object.entries(value)) {
      collectAllContainerKeys(v, [...path, k], out)
    }
  }
  return out
}

function findMatchingPaths(
  value: JsonValue,
  query: string,
  path: PathSegment[] = [],
  matches = new Set<string>(),
  ancestors = new Set<string>(),
): { matches: Set<string>; ancestors: Set<string> } {
  const q = query.toLowerCase()
  const key = pathToKey(path)
  const lastSeg = path.length > 0 ? String(path[path.length - 1]) : ''
  let hit = lastSeg.toLowerCase().includes(q)

  if (value === null) {
    if ('null'.includes(q)) hit = true
  } else if (typeof value !== 'object') {
    if (String(value).toLowerCase().includes(q)) hit = true
  }

  let childHit = false
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      const before = matches.size
      findMatchingPaths(item, query, [...path, index], matches, ancestors)
      if (matches.size > before) childHit = true
    })
  } else if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      const before = matches.size
      findMatchingPaths(v, query, [...path, k], matches, ancestors)
      if (matches.size > before) childHit = true
    }
  }

  if (hit) matches.add(key)
  if (childHit) ancestors.add(key)
  return { matches, ancestors }
}

function summarizeContainer(value: JsonObject | JsonArray): string {
  if (Array.isArray(value)) {
    return value.length === 0 ? '[ ]' : `[ ${value.length} 项 ]`
  }
  const keys = Object.keys(value)
  return keys.length === 0 ? '{ }' : `{ ${keys.length} 键 }`
}

export default function JsonTreeEditor({ value, onChange }: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<EditingState>(null)
  const [selectedPath, setSelectedPath] = useState<PathSegment[]>([])
  const { copy } = useCopy()

  const searchMatches = useMemo(() => {
    const q = search.trim()
    if (!q) return null
    return findMatchingPaths(value, q)
  }, [value, search])

  const expandAll = () => setCollapsed(new Set())
  const collapseAll = () => {
    const all = collectAllContainerKeys(value)
    all.delete(pathToKey([]))
    setCollapsed(all)
  }

  const toggleCollapse = (key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const startEditKey = (parentPath: PathSegment[], oldKey: string, pKey: string) => {
    setEditing({ kind: 'key', pathKey: pKey, parentPath, oldKey, draft: oldKey })
  }

  const startEditValue = (path: PathSegment[], nodeValue: JsonValue, pKey: string) => {
    const type = getJsonType(nodeValue)
    if (type === 'boolean') {
      onChange(setAtPath(value, path, !nodeValue))
      return
    }
    const draft =
      type === 'string'
        ? String(nodeValue)
        : type === 'number'
          ? String(nodeValue)
          : type === 'null'
            ? ''
            : ''
    setEditing({ kind: 'value', pathKey: pKey, path, type, draft })
  }

  const startAddChild = (containerPath: PathSegment[], isArray: boolean, pKey: string) => {
    setCollapsed((prev) => {
      if (!prev.has(pKey)) return prev
      const next = new Set(prev)
      next.delete(pKey)
      return next
    })
    setEditing({
      kind: 'add',
      pathKey: pKey,
      containerPath,
      isArray,
      keyDraft: '',
      type: 'string',
      valueDraft: '',
    })
  }

  const commitEdit = () => {
    if (!editing) return
    if (editing.kind === 'key') {
      const nextKey = editing.draft.trim()
      if (nextKey && nextKey !== editing.oldKey) {
        onChange(renameKeyAtPath(value, editing.parentPath, editing.oldKey, nextKey))
      }
    } else if (editing.kind === 'value') {
      const nextVal = convertToType(editing.draft, editing.type)
      onChange(setAtPath(value, editing.path, nextVal))
    } else if (editing.kind === 'add') {
      const nextVal =
        editing.type === 'object' || editing.type === 'array' || editing.type === 'null'
          ? defaultValueForType(editing.type)
          : convertToType(editing.valueDraft, editing.type)
      onChange(
        addChildAtPath(
          value,
          editing.containerPath,
          editing.isArray ? null : editing.keyDraft,
          nextVal,
        ),
      )
    }
    setEditing(null)
  }

  const copyPath = (path: PathSegment[]) => {
    const formatted = formatJsonPath(path)
    void copy(formatted, `path:${formatted}`)
    toast(`已复制路径 ${formatted}`)
  }

  const copyValue = (nodeValue: JsonValue, pKey: string) => {
    const text = typeof nodeValue === 'string' ? nodeValue : JSON.stringify(nodeValue, null, 2)
    void copy(text, `val:${pKey}`)
    toast('已复制节点值')
  }

  const renderNode = (
    nodeValue: JsonValue,
    path: PathSegment[],
    label: string | number | null,
    depth: number,
  ) => {
    const pKey = pathToKey(path)
    const type = getJsonType(nodeValue)
    const isContainer = type === 'object' || type === 'array'
    const isCollapsed = searchMatches
      ? !searchMatches.ancestors.has(pKey) && collapsed.has(pKey)
      : collapsed.has(pKey)
    const isMatch = searchMatches?.matches.has(pKey) ?? false
    const isRoot = path.length === 0
    const parentPath = path.slice(0, -1)
    const isSelected = pathToKey(selectedPath) === pKey
    const timestamp = !isContainer ? detectTimestamp(nodeValue) : null

    const isEditingKey = editing?.kind === 'key' && editing.pathKey === pKey
    const isEditingValue = editing?.kind === 'value' && editing.pathKey === pKey
    const isAddingHere = editing?.kind === 'add' && editing.pathKey === pKey

    const entries: [string | number, JsonValue][] = isContainer
      ? Array.isArray(nodeValue)
        ? nodeValue.map((item, idx) => [idx, item])
        : Object.entries(nodeValue as JsonObject)
      : []

    return (
      <div key={pKey} className="pd-tree-branch">
        <div
          className={`pd-tree-row${isMatch ? ' is-match' : ''}${isSelected ? ' is-selected' : ''}`}
          style={{ paddingLeft: `${depth * 18 + 8}px` }}
          onClick={() => setSelectedPath(path)}
        >
          {isContainer ? (
            <button
              type="button"
              className={`pd-tree-caret${isCollapsed ? '' : ' is-open'}`}
              aria-label={isCollapsed ? '展开节点' : '折叠节点'}
              onClick={(event) => {
                event.stopPropagation()
                toggleCollapse(pKey)
              }}
            >
              <Icon name="caret" size={12} />
            </button>
          ) : (
            <span className="pd-tree-caret-spacer" aria-hidden="true" />
          )}

          {label !== null && (
            <>
              {typeof label === 'string' ? (
                isEditingKey ? (
                  <InlineInput
                    value={editing.draft}
                    onChange={(draft) => setEditing({ ...editing, draft })}
                    onCommit={commitEdit}
                    onCancel={() => setEditing(null)}
                    ariaLabel="编辑键名"
                    className="pd-tree-inline-input is-key"
                  />
                ) : (
                  <button
                    type="button"
                    className="pd-tree-key"
                    title="点击重命名键"
                    onClick={(event) => {
                      event.stopPropagation()
                      startEditKey(parentPath, label, pKey)
                    }}
                  >
                    {label}
                  </button>
                )
              ) : (
                <span className="pd-tree-index">{label}</span>
              )}
              <span className="pd-tree-colon">:</span>
            </>
          )}

          {isEditingValue ? (
            <div className="pd-tree-editor-inline" onClick={(event) => event.stopPropagation()}>
              <select
                className="pd-tree-type-select"
                value={editing.type}
                aria-label="值类型"
                onChange={(event) => {
                  const nextType = event.target.value as JsonType
                  setEditing({
                    ...editing,
                    type: nextType,
                    draft: nextType === 'boolean' ? 'false' : nextType === 'null' ? '' : editing.draft,
                  })
                }}
              >
                {TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {editing.type === 'boolean' ? (
                <select
                  className="pd-tree-type-select"
                  value={editing.draft === 'true' ? 'true' : 'false'}
                  aria-label="布尔值"
                  onChange={(event) => setEditing({ ...editing, draft: event.target.value })}
                  autoFocus
                >
                  <option value="true">true</option>
                  <option value="false">false</option>
                </select>
              ) : editing.type === 'null' || editing.type === 'object' || editing.type === 'array' ? (
                <span className="pd-tree-val-preview">
                  {editing.type === 'null' ? 'null' : editing.type === 'object' ? '{}' : '[]'}
                </span>
              ) : (
                <InlineInput
                  value={editing.draft}
                  onChange={(draft) => setEditing({ ...editing, draft })}
                  onCommit={commitEdit}
                  onCancel={() => setEditing(null)}
                  ariaLabel="编辑值"
                  className="pd-tree-inline-input"
                />
              )}

              <button type="button" className="pd-tree-mini-btn is-primary" onClick={commitEdit} aria-label="保存">
                <Icon name="check" size={12} />
              </button>
              <button
                type="button"
                className="pd-tree-mini-btn"
                onClick={() => setEditing(null)}
                aria-label="取消"
              >
                <Icon name="x" size={12} />
              </button>
            </div>
          ) : isContainer ? (
            <button
              type="button"
              className="pd-tree-summary"
              onClick={(event) => {
                event.stopPropagation()
                toggleCollapse(pKey)
              }}
            >
              {summarizeContainer(nodeValue as JsonObject | JsonArray)}
            </button>
          ) : (
            <button
              type="button"
              className={`pd-tree-val is-${type}`}
              title={type === 'boolean' ? '点击切换 true / false' : '点击编辑值'}
              onClick={(event) => {
                event.stopPropagation()
                startEditValue(path, nodeValue, pKey)
              }}
            >
              {type === 'string'
                ? `"${String(nodeValue)}"`
                : type === 'null'
                  ? 'null'
                  : String(nodeValue)}
            </button>
          )}

          {timestamp && !isEditingValue && (
            <span className="pd-tree-timestamp" title="识别为时间戳（东八区）">
              {timestamp}
            </span>
          )}

          <div className="pd-tree-actions" onClick={(event) => event.stopPropagation()}>
            <button
              type="button"
              className="pd-tree-action"
              title={`复制路径 ${formatJsonPath(path)}`}
              aria-label="复制路径"
              onClick={() => copyPath(path)}
            >
              <Icon name="path" size={13} />
            </button>
            <button
              type="button"
              className="pd-tree-action"
              title="复制值"
              aria-label="复制值"
              onClick={() => copyValue(nodeValue, pKey)}
            >
              <Icon name="copy" size={13} />
            </button>
            {isContainer && (
              <button
                type="button"
                className="pd-tree-action"
                title={Array.isArray(nodeValue) ? '添加数组项' : '添加字段'}
                aria-label={Array.isArray(nodeValue) ? '添加数组项' : '添加字段'}
                onClick={() => startAddChild(path, Array.isArray(nodeValue), pKey)}
              >
                <Icon name="plus" size={13} />
              </button>
            )}
            {!isRoot && (
              <>
                <button
                  type="button"
                  className="pd-tree-action"
                  title="复制一份节点"
                  aria-label="复制一份节点"
                  onClick={() => onChange(duplicateAtPath(value, path))}
                >
                  <Icon name="duplicate" size={13} />
                </button>
                <button
                  type="button"
                  className="pd-tree-action is-danger"
                  title="删除节点"
                  aria-label="删除节点"
                  onClick={() => onChange(deleteAtPath(value, path))}
                >
                  <Icon name="trash" size={13} />
                </button>
              </>
            )}
          </div>
        </div>

        {isContainer && !isCollapsed && (
          <div className="pd-tree-children">
            {entries.map(([childKey, childVal]) =>
              renderNode(childVal, [...path, childKey], childKey, depth + 1),
            )}

            {isAddingHere && (
              <div
                className="pd-tree-add-row"
                style={{ paddingLeft: `${(depth + 1) * 18 + 26}px` }}
                onClick={(event) => event.stopPropagation()}
              >
                {!editing.isArray && (
                  <input
                    className="pd-tree-inline-input is-key"
                    value={editing.keyDraft}
                    onChange={(event) => setEditing({ ...editing, keyDraft: event.target.value })}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') commitEdit()
                      if (event.key === 'Escape') setEditing(null)
                    }}
                    placeholder="字段名"
                    aria-label="新字段名"
                    autoFocus
                  />
                )}
                <select
                  className="pd-tree-type-select"
                  value={editing.type}
                  aria-label="新值类型"
                  onChange={(event) => setEditing({ ...editing, type: event.target.value as JsonType })}
                >
                  {TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {editing.type === 'boolean' ? (
                  <select
                    className="pd-tree-type-select"
                    value={editing.valueDraft === 'true' ? 'true' : 'false'}
                    aria-label="新布尔值"
                    onChange={(event) => setEditing({ ...editing, valueDraft: event.target.value })}
                    autoFocus={editing.isArray}
                  >
                    <option value="false">false</option>
                    <option value="true">true</option>
                  </select>
                ) : editing.type === 'string' || editing.type === 'number' ? (
                  <input
                    className="pd-tree-inline-input"
                    value={editing.valueDraft}
                    onChange={(event) => setEditing({ ...editing, valueDraft: event.target.value })}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') commitEdit()
                      if (event.key === 'Escape') setEditing(null)
                    }}
                    placeholder={editing.type === 'number' ? '0' : '值'}
                    aria-label="新值"
                    autoFocus={editing.isArray}
                  />
                ) : null}
                <button type="button" className="pd-tree-mini-btn is-primary" onClick={commitEdit} aria-label="确认添加">
                  <Icon name="check" size={12} />
                </button>
                <button
                  type="button"
                  className="pd-tree-mini-btn"
                  onClick={() => setEditing(null)}
                  aria-label="取消添加"
                >
                  <Icon name="x" size={12} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="pd-tree-panel">
      <div className="pd-tree-bar">
        <div className="pd-search-wrap">
          <Icon name="search" size={14} className="pd-search-icon" />
          <input
            type="search"
            className="pd-search-input"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜索键名或值…"
            aria-label="搜索树节点"
          />
          {searchMatches && (
            <span className="pd-search-count">{searchMatches.matches.size} 处</span>
          )}
        </div>

        <div className="pd-tree-bar-actions">
          <button type="button" className="pd-btn-ghost" onClick={expandAll} title="全部展开" aria-label="全部展开">
            <Icon name="unfoldAll" size={14} />
            <span className="pd-hide-xs">展开</span>
          </button>
          <button type="button" className="pd-btn-ghost" onClick={collapseAll} title="全部折叠" aria-label="全部折叠">
            <Icon name="foldAll" size={14} />
            <span className="pd-hide-xs">折叠</span>
          </button>
        </div>
      </div>

      <div className="pd-tree-scroll" role="tree" aria-label="JSON 树形视图">
        {renderNode(value, [], null, 0)}
      </div>

      <div className="pd-tree-foot">
        <span className="pd-tree-breadcrumb" title={formatJsonPath(selectedPath)}>
          {formatJsonPath(selectedPath)}
        </span>
        <span className="pd-tree-hint">点击键或值直接编辑</span>
      </div>
    </div>
  )
}

function InlineInput({
  value,
  onChange,
  onCommit,
  onCancel,
  ariaLabel,
  className,
}: {
  value: string
  onChange: (next: string) => void
  onCommit: () => void
  onCancel: () => void
  ariaLabel: string
  className?: string
}) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
  }, [])
  return (
    <input
      ref={ref}
      className={className}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          onCommit()
        } else if (event.key === 'Escape') {
          event.preventDefault()
          onCancel()
        }
      }}
      aria-label={ariaLabel}
      spellCheck={false}
    />
  )
}
