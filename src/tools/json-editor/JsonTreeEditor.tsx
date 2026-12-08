import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
} from '@ui-sdk/react/menu'
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
} from '@/components/liquid-glass'
import { GlassCard } from '@/components/liquid-glass/glass-card'
import {
  GlassDropdownMenu,
  GlassDropdownMenuContent,
  GlassDropdownMenuItem,
  GlassDropdownMenuTrigger,
} from '@/components/liquid-glass/glass-dropdown-menu'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { SURFACE_CARD } from '@/components/liquid-glass/glass-popup'
import { toast } from '@/components/liquid-glass/glass-toast'
import Icon from '../../components/Icon'
import { useCopy } from '../../lib/useCopy'
import {
  addChildAtPath,
  changeNodeType,
  convertToType,
  defaultValueForType,
  deleteAtPath,
  detectTimestamp,
  duplicateAtPath,
  formatJsonPath,
  getJsonType,
  insertSiblingAtPath,
  moveNodeAtPath,
  pathToKey,
  renameKeyAtPath,
  ROOT_PATH_KEY,
  setAtPath,
  sortContainerAtPath,
  wrapAtPath,
} from './jsonUtils'
import type { JsonType, JsonValue, PathSegment } from './jsonUtils'
import { collectAllContainerKeys, flattenJsonTree } from './treeFlatten'
import type { FlatNodeRow, TreeEditingAnchor } from './treeFlatten'
import { searchJsonTree, splitHighlightSegments } from './treeSearch'
import type { SearchScope, TreeSearchOptions } from './treeSearch'

type Props = {
  value: JsonValue
  onChange: (next: JsonValue) => void
}

type EditingState =
  | { kind: 'key'; pathKey: string; parentPath: PathSegment[]; oldKey: string; draft: string }
  | { kind: 'value'; pathKey: string; path: PathSegment[]; type: JsonType; draft: string }
  | {
      kind: 'add'
      pathKey: string
      containerPath: PathSegment[]
      isArray: boolean
      keyDraft: string
      type: JsonType
      valueDraft: string
    }
  | {
      kind: 'insert'
      pathKey: string
      targetPath: PathSegment[]
      position: 'before' | 'after'
      parentIsArray: boolean
      keyDraft: string
      type: JsonType
      valueDraft: string
    }
  | null

type NodeMenuState = {
  pKey: string
  path: PathSegment[]
  nodeValue: JsonValue
  siblingIndex: number
  siblingCount: number
  parentIsArray: boolean
  anchor: HTMLElement | { x: number; y: number }
  align: 'start' | 'end'
  sideOffset: number
  source: 'button' | 'context'
  nonce: number
}

const ROW_HEIGHT = 30
const EDIT_EXTRA_HEIGHT = 14
const VIRTUAL_OVERSCAN = 18

const TYPE_OPTIONS: { value: JsonType; label: string }[] = [
  { value: 'string', label: 'str' },
  { value: 'number', label: 'num' },
  { value: 'boolean', label: 'bool' },
  { value: 'null', label: 'null' },
  { value: 'object', label: '{}' },
  { value: 'array', label: '[]' },
]

const SCOPE_META: Record<SearchScope, { label: string; title: string; next: SearchScope }> = {
  all: { label: '键+值', title: '搜索范围：键名和值（点击切到仅键名）', next: 'key' },
  key: { label: '仅键', title: '搜索范围：仅键名（点击切到仅值）', next: 'value' },
  value: { label: '仅值', title: '搜索范围：仅值（点击切到键名和值）', next: 'all' },
}

function renderHighlighted(text: string, matcher: RegExp | null, isActive: boolean): ReactNode {
  if (!matcher) return text
  const segments = splitHighlightSegments(text, matcher)
  if (segments.length === 1 && !segments[0].hit) return text
  return segments.map((seg, idx) =>
    seg.hit ? (
      <mark key={idx} className={`pd-search-mark${isActive ? ' is-current' : ''}`}>
        {seg.text}
      </mark>
    ) : (
      seg.text
    ),
  )
}

function summarizeContainerCount(isArray: boolean, count: number): string {
  if (isArray) return count === 0 ? '[ ]' : `[ ${count} 项 ]`
  return count === 0 ? '{ }' : `{ ${count} 键 }`
}

function GlassMiniPicker<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (next: T) => void
  ariaLabel: string
}) {
  const current = options.find((o) => o.value === value)?.label ?? value
  return (
    <GlassDropdownMenu tempo="quick">
      <GlassDropdownMenuTrigger
        aria-label={ariaLabel}
        className="h-8 px-3 text-[12px] font-mono"
      >
        <span>{current}</span>
        <Icon name="chevronDown" size={12} />
      </GlassDropdownMenuTrigger>
      <GlassDropdownMenuContent align="start" className="min-w-24 text-[13px]">
        {options.map((opt) => (
          <GlassDropdownMenuItem
            key={opt.value}
            className="h-8 px-3 font-mono text-[12.5px]"
            onSelect={() => onChange(opt.value)}
          >
            <span className="flex w-full items-center justify-between gap-2">
              <span>{opt.label}</span>
              {opt.value === value && <Icon name="check" size={12} />}
            </span>
          </GlassDropdownMenuItem>
        ))}
      </GlassDropdownMenuContent>
    </GlassDropdownMenu>
  )
}

function JsonTreeEditor({ value, onChange }: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const [search, setSearch] = useState('')
  const [searchOpts, setSearchOpts] = useState<TreeSearchOptions>({
    caseSensitive: false,
    wholeWord: false,
    regex: false,
    scope: 'all',
  })
  const [activeMatchIdx, setActiveMatchIdx] = useState(0)
  const [scrollSignal, setScrollSignal] = useState<{ nonce: number; block: 'center' | 'nearest' }>({
    nonce: 0,
    block: 'nearest',
  })
  const [editing, setEditing] = useState<EditingState>(null)
  const [selectedPath, setSelectedPath] = useState<PathSegment[]>([])
  const [nodeMenu, setNodeMenu] = useState<NodeMenuState | null>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(640)

  const treeScrollRef = useRef<HTMLDivElement>(null)
  const scrollRafRef = useRef<number | null>(null)
  const lastClosedRef = useRef<{ pKey: string; source: 'button' | 'context'; at: number } | null>(null)
  const menuNonceRef = useRef(0)
  const { copy } = useCopy()

  const deferredSearch = useDeferredValue(search)

  useEffect(() => {
    const el = treeScrollRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const update = () => {
      const h = el.clientHeight
      if (h > 0) setViewportHeight(h)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current)
    }
  }, [])

  const handleTreeScroll = useCallback(() => {
    if (scrollRafRef.current !== null) return
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null
      const top = treeScrollRef.current?.scrollTop ?? 0
      setScrollTop(top)
    })
  }, [])

  const openNodeMenu = useCallback((next: Omit<NodeMenuState, 'nonce'>) => {
    setSelectedPath(next.path)
    menuNonceRef.current += 1
    setNodeMenu({ ...next, nonce: menuNonceRef.current })
  }, [])

  const searchResult = useMemo(
    () => searchJsonTree(value, deferredSearch, searchOpts),
    [value, deferredSearch, searchOpts],
  )

  const matchOrder = searchResult?.ok ? searchResult.order : []
  const safeMatchIdx =
    matchOrder.length > 0 ? ((activeMatchIdx % matchOrder.length) + matchOrder.length) % matchOrder.length : -1
  const activeMatch = safeMatchIdx >= 0 ? matchOrder[safeMatchIdx] : null

  // Anchor changes only when editing target changes, not on draft keystrokes
  const editingKind = editing?.kind ?? null
  const editingPathKey = editing?.pathKey ?? ''
  const editingPos = editing?.kind === 'insert' ? editing.position : null
  const editingIsArray =
    editing?.kind === 'add'
      ? editing.isArray
      : editing?.kind === 'insert'
        ? editing.parentIsArray
        : false

  const editingAnchor = useMemo<TreeEditingAnchor>(() => {
    if (!editingKind) return null
    if (editingKind === 'key' || editingKind === 'value') {
      return { kind: editingKind, pathKey: editingPathKey }
    }
    if (editingKind === 'add') {
      return { kind: 'add', pathKey: editingPathKey, isArray: editingIsArray }
    }
    return {
      kind: 'insert',
      pathKey: editingPathKey,
      position: editingPos ?? 'after',
      parentIsArray: editingIsArray,
    }
  }, [editingKind, editingPathKey, editingPos, editingIsArray])

  const searchAncestors = searchResult?.ok ? searchResult.ancestors : null

  const flattened = useMemo(
    () => flattenJsonTree(value, collapsed, searchAncestors, editingAnchor),
    [value, collapsed, searchAncestors, editingAnchor],
  )

  const { rows, indexByPathKey, editingRowIndex } = flattened
  const totalHeight =
    rows.length * ROW_HEIGHT + (editingRowIndex >= 0 ? EDIT_EXTRA_HEIGHT : 0)

  const getRowTop = useCallback(
    (index: number) =>
      index * ROW_HEIGHT + (editingRowIndex >= 0 && index > editingRowIndex ? EDIT_EXTRA_HEIGHT : 0),
    [editingRowIndex],
  )

  const revealAncestors = useCallback((path: PathSegment[]) => {
    if (path.length === 0) return
    setCollapsed((prev) => {
      if (prev.size === 0) return prev
      let changed = false
      const next = new Set(prev)
      for (let i = 0; i < path.length; i++) {
        const ancestorKey = pathToKey(path.slice(0, i))
        if (next.delete(ancestorKey)) changed = true
      }
      return changed ? next : prev
    })
  }, [])

  // Reset active match to first hit when query or search options change
  useEffect(() => {
    setActiveMatchIdx(0)
    if (deferredSearch) {
      setScrollSignal((prev) => ({ nonce: prev.nonce + 1, block: 'nearest' }))
    }
  }, [deferredSearch, searchOpts])

  // Virtually scroll directly to the active match row in O(1)
  useEffect(() => {
    if (!activeMatch || scrollSignal.nonce === 0) return
    const idx = indexByPathKey.get(activeMatch.pathKey)
    if (idx === undefined) return
    const container = treeScrollRef.current
    if (!container) return

    const rowTop = getRowTop(idx)
    const rowBottom = rowTop + ROW_HEIGHT
    const viewTop = container.scrollTop
    const viewHeight = container.clientHeight || viewportHeight
    const viewBottom = viewTop + viewHeight

    let targetTop: number | null = null
    if (scrollSignal.block === 'center') {
      targetTop = Math.max(0, rowTop - (viewHeight - ROW_HEIGHT) / 2)
    } else if (rowTop < viewTop + 12 || rowBottom > viewBottom - 12) {
      targetTop = Math.max(0, rowTop - (viewHeight - ROW_HEIGHT) / 2)
    }

    if (targetTop === null) return
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const distance = Math.abs(targetTop - viewTop)
    if (reduced || distance > viewHeight * 1.5) {
      container.scrollTop = targetTop
      setScrollTop(container.scrollTop)
    } else {
      container.scrollTo({ top: targetTop, behavior: 'smooth' })
    }
  }, [activeMatch?.pathKey, scrollSignal.nonce, scrollSignal.block, indexByPathKey, getRowTop, viewportHeight])

  const stepMatch = useCallback(
    (delta: 1 | -1) => {
      if (matchOrder.length === 0) return
      const base = safeMatchIdx === -1 ? (delta > 0 ? -1 : 0) : safeMatchIdx
      const nextIdx = (base + delta + matchOrder.length) % matchOrder.length
      const nextItem = matchOrder[nextIdx]
      setActiveMatchIdx(nextIdx)
      revealAncestors(nextItem.path)
      setSelectedPath(nextItem.path)
      setScrollSignal((prev) => ({ nonce: prev.nonce + 1, block: 'center' }))
    },
    [matchOrder, safeMatchIdx, revealAncestors],
  )

  const toggleSearchOpt = (key: 'caseSensitive' | 'wholeWord' | 'regex') => {
    setSearchOpts((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const cycleSearchScope = () => {
    setSearchOpts((prev) => ({ ...prev, scope: SCOPE_META[prev.scope].next }))
  }

  const expandAll = () => setCollapsed(new Set())
  const collapseAll = () => {
    const all = collectAllContainerKeys(value)
    all.delete(ROOT_PATH_KEY)
    setCollapsed(all)
    if (treeScrollRef.current) treeScrollRef.current.scrollTop = 0
    setScrollTop(0)
  }

  const toggleCollapse = useCallback((key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])

  const startEditKey = (parentPath: PathSegment[], oldKey: string, pKey: string) => {
    setEditing({ kind: 'key', pathKey: pKey, parentPath, oldKey, draft: oldKey })
  }

  const startEditValue = (path: PathSegment[], nodeValue: JsonValue, pKey: string) => {
    const type = getJsonType(nodeValue)
    if (type === 'boolean') {
      onChange(setAtPath(value, path, !nodeValue))
      return
    }
    const draft = type === 'string' || type === 'number' ? String(nodeValue) : ''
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

  const startInsertSibling = (
    targetPath: PathSegment[],
    position: 'before' | 'after',
    parentIsArray: boolean,
    pKey: string,
  ) => {
    setEditing({
      kind: 'insert',
      pathKey: pKey,
      targetPath,
      position,
      parentIsArray,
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
    } else if (editing.kind === 'insert') {
      const nextVal =
        editing.type === 'object' || editing.type === 'array' || editing.type === 'null'
          ? defaultValueForType(editing.type)
          : convertToType(editing.valueDraft, editing.type)
      onChange(
        insertSiblingAtPath(
          value,
          editing.targetPath,
          editing.position,
          editing.parentIsArray ? null : editing.keyDraft,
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

  const renderComposerRow = (
    indentDepth: number,
    isArray: boolean,
    keyDraft: string,
    type: JsonType,
    valueDraft: string,
    onUpdate: (patch: { keyDraft?: string; type?: JsonType; valueDraft?: string }) => void,
    labelHint?: string,
  ) => (
    <div
      className="pd-tree-add-row"
      style={{ paddingLeft: `${indentDepth * 18 + 26}px` }}
      onClick={(event) => event.stopPropagation()}
    >
      {labelHint && <span className="pd-tree-composer-tag">{labelHint}</span>}
      {!isArray && (
        <GlassInput
          size="sm"
          clearable={false}
          value={keyDraft}
          onValueChange={(next) => onUpdate({ keyDraft: next })}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commitEdit()
            if (event.key === 'Escape') setEditing(null)
          }}
          placeholder="字段名"
          aria-label="新字段名"
          className="w-36"
          inputClassName="font-mono text-[12.5px]"
          autoFocus
        />
      )}
      <GlassMiniPicker
        value={type}
        options={TYPE_OPTIONS}
        onChange={(nextType) => onUpdate({ type: nextType })}
        ariaLabel="新值类型"
      />
      {type === 'boolean' ? (
        <GlassMiniPicker
          value={valueDraft === 'true' ? 'true' : 'false'}
          options={[
            { value: 'false', label: 'false' },
            { value: 'true', label: 'true' },
          ]}
          onChange={(nextVal) => onUpdate({ valueDraft: nextVal })}
          ariaLabel="新布尔值"
        />
      ) : type === 'string' || type === 'number' ? (
        <GlassInput
          size="sm"
          clearable={false}
          value={valueDraft}
          onValueChange={(next) => onUpdate({ valueDraft: next })}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commitEdit()
            if (event.key === 'Escape') setEditing(null)
          }}
          placeholder={type === 'number' ? '0' : '值'}
          aria-label="新值"
          className="w-44"
          inputClassName="font-mono text-[12.5px]"
          autoFocus={isArray}
        />
      ) : null}
      <GlassButton
        size="sm"
        material="tinted"
        className="pd-accent-glass-btn w-8 px-0"
        icon={<Icon name="check" size={13} />}
        onClick={commitEdit}
        aria-label="确认"
      />
      <GlassButton
        size="sm"
        material="tinted"
        className="pd-neutral-glass-btn w-8 px-0"
        icon={<Icon name="x" size={13} />}
        onClick={() => setEditing(null)}
        aria-label="取消"
      />
    </div>
  )

  const selectedPathKey = useMemo(() => pathToKey(selectedPath), [selectedPath])
  const activeMatcher = searchResult?.ok ? searchResult.matcher : null
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - VIRTUAL_OVERSCAN)
  const endIdx = Math.min(
    rows.length - 1,
    Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + VIRTUAL_OVERSCAN,
  )

  const renderNodeRow = (row: FlatNodeRow) => {
    const {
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
    } = row
    const matchItem = searchResult?.ok ? searchResult.byKey.get(pKey) : undefined
    const isMatch = Boolean(matchItem)
    const isActiveMatch = activeMatch?.pathKey === pKey
    const isSelected = selectedPathKey === pKey
    const isMenuOpen = nodeMenu?.pKey === pKey
    const timestamp = !isContainer ? detectTimestamp(nodeValue) : null
    const parentPath = path.slice(0, -1)

    const isEditingKey = editing?.kind === 'key' && editing.pathKey === pKey
    const isEditingValue = editing?.kind === 'value' && editing.pathKey === pKey

    return (
      <div
        data-path-key={pKey}
        className={`pd-tree-row${isMatch ? ' is-match' : ''}${isActiveMatch ? ' is-active-match' : ''}${isSelected ? ' is-selected' : ''}${isMenuOpen ? ' is-menu-open' : ''}${isEditingKey || isEditingValue ? ' is-editing' : ''}`}
        style={{ paddingLeft: `${depth * 18 + 8}px` }}
        onClick={() => setSelectedPath(path)}
        onContextMenu={(event) => {
          if (event.target instanceof Element && event.target.closest('input, textarea')) return
          event.preventDefault()
          openNodeMenu({
            pKey,
            path,
            nodeValue,
            siblingIndex,
            siblingCount,
            parentIsArray,
            anchor: { x: event.clientX, y: event.clientY },
            align: 'start',
            sideOffset: 4,
            source: 'context',
          })
        }}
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
                <div className="pd-tree-editor-inline" onClick={(event) => event.stopPropagation()}>
                  <GlassInput
                    size="sm"
                    clearable={false}
                    value={editing.draft}
                    onValueChange={(draft) => setEditing({ ...editing, draft })}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') commitEdit()
                      if (event.key === 'Escape') setEditing(null)
                    }}
                    aria-label="编辑键名"
                    className="w-36"
                    inputClassName="font-mono text-[12.5px]"
                    autoFocus
                  />
                  <GlassButton
                    size="sm"
                    material="tinted"
                    className="pd-accent-glass-btn w-8 px-0"
                    icon={<Icon name="check" size={13} />}
                    onClick={commitEdit}
                    aria-label="保存键名"
                  />
                  <GlassButton
                    size="sm"
                    material="tinted"
                    className="pd-neutral-glass-btn w-8 px-0"
                    icon={<Icon name="x" size={13} />}
                    onClick={() => setEditing(null)}
                    aria-label="取消编辑键名"
                  />
                </div>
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
                  {matchItem?.matchedKey
                    ? renderHighlighted(label, activeMatcher, isActiveMatch)
                    : label}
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
            <GlassMiniPicker
              value={editing.type}
              options={TYPE_OPTIONS}
              onChange={(nextType) =>
                setEditing({
                  ...editing,
                  type: nextType,
                  draft: nextType === 'boolean' ? 'false' : nextType === 'null' ? '' : editing.draft,
                })
              }
              ariaLabel="值类型"
            />

            {editing.type === 'boolean' ? (
              <GlassMiniPicker
                value={editing.draft === 'true' ? 'true' : 'false'}
                options={[
                  { value: 'true', label: 'true' },
                  { value: 'false', label: 'false' },
                ]}
                onChange={(nextVal) => setEditing({ ...editing, draft: nextVal })}
                ariaLabel="布尔值"
              />
            ) : editing.type === 'null' || editing.type === 'object' || editing.type === 'array' ? (
              <span className="pd-tree-val-preview">
                {editing.type === 'null' ? 'null' : editing.type === 'object' ? '{}' : '[]'}
              </span>
            ) : (
              <GlassInput
                size="sm"
                clearable={false}
                value={editing.draft}
                onValueChange={(draft) => setEditing({ ...editing, draft })}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') commitEdit()
                  if (event.key === 'Escape') setEditing(null)
                }}
                aria-label="编辑值"
                className="w-48"
                inputClassName="font-mono text-[12.5px]"
                autoFocus
              />
            )}

            <GlassButton
              size="sm"
              material="tinted"
              className="pd-accent-glass-btn w-8 px-0"
              icon={<Icon name="check" size={13} />}
              onClick={commitEdit}
              aria-label="保存"
            />
            <GlassButton
              size="sm"
              material="tinted"
              className="pd-neutral-glass-btn w-8 px-0"
              icon={<Icon name="x" size={13} />}
              onClick={() => setEditing(null)}
              aria-label="取消"
            />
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
            {summarizeContainerCount(type === 'array', childCount)}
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
            {type === 'string' ? (
              <>
                &quot;
                {matchItem?.matchedValue
                  ? renderHighlighted(String(nodeValue), activeMatcher, isActiveMatch)
                  : String(nodeValue)}
                &quot;
              </>
            ) : type === 'null' ? (
              matchItem?.matchedValue ? (
                renderHighlighted('null', activeMatcher, isActiveMatch)
              ) : (
                'null'
              )
            ) : matchItem?.matchedValue ? (
              renderHighlighted(String(nodeValue), activeMatcher, isActiveMatch)
            ) : (
              String(nodeValue)
            )}
          </button>
        )}

        {timestamp && !isEditingValue && (
          <span className="pd-tree-timestamp" title="识别为时间戳（东八区）">
            {timestamp}
          </span>
        )}

        <div className="pd-tree-actions" onClick={(event) => event.stopPropagation()}>
          {isContainer && (
            <button
              type="button"
              className="pd-tree-action"
              title={type === 'array' ? '添加数组项' : '添加字段'}
              aria-label={type === 'array' ? '添加数组项' : '添加字段'}
              onClick={() => startAddChild(path, type === 'array', pKey)}
            >
              <Icon name="plus" size={13} />
            </button>
          )}

          <button
            type="button"
            className="pd-tree-action"
            title="更多节点操作"
            aria-label="更多节点操作"
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            onClick={(event) => {
              const last = lastClosedRef.current
              if (
                last &&
                last.pKey === pKey &&
                last.source === 'button' &&
                Date.now() - last.at < 180
              ) {
                lastClosedRef.current = null
                return
              }
              openNodeMenu({
                pKey,
                path,
                nodeValue,
                siblingIndex,
                siblingCount,
                parentIsArray,
                anchor: event.currentTarget,
                align: 'end',
                sideOffset: 6,
                source: 'button',
              })
            }}
          >
            <Icon name="more" size={14} />
          </button>
        </div>
      </div>
    )
  }

  const visibleSlice: ReactNode[] = []
  for (let i = startIdx; i <= endIdx; i++) {
    const row = rows[i]
    const top = getRowTop(i)
    let inner: ReactNode = null

    if (row.kind === 'node') {
      inner = renderNodeRow(row)
    } else if (row.kind === 'inline-add') {
      inner = (
        <div
          className="pd-tree-inline-add-wrap"
          style={{ paddingLeft: `${row.depth * 18 + 26}px` }}
        >
          <button
            type="button"
            className="pd-tree-inline-add-btn"
            onClick={(event) => {
              event.stopPropagation()
              startAddChild(row.containerPath, row.isArray, row.containerPathKey)
            }}
          >
            <Icon name="plus" size={12} />
            <span>{row.isArray ? '添加项' : '添加字段'}</span>
          </button>
        </div>
      )
    } else if (row.kind === 'composer' && (editing?.kind === 'add' || editing?.kind === 'insert')) {
      inner = renderComposerRow(
        row.depth,
        row.isArray,
        editing.keyDraft,
        editing.type,
        editing.valueDraft,
        (patch) => setEditing({ ...editing, ...patch }),
        row.labelHint,
      )
    }

    visibleSlice.push(
      <div
        key={row.rowKey}
        className="pd-tree-vrow"
        style={{ transform: `translateY(${top}px)` }}
      >
        {inner}
      </div>,
    )
  }

  const scopeMeta = SCOPE_META[searchOpts.scope]

  return (
    <div
      className="pd-tree-panel"
      onKeyDown={(event) => {
        if (event.key === 'F3' && matchOrder.length > 0) {
          event.preventDefault()
          stepMatch(event.shiftKey ? -1 : 1)
        } else if (
          (event.metaKey || event.ctrlKey) &&
          event.key.toLowerCase() === 'g' &&
          matchOrder.length > 0
        ) {
          event.preventDefault()
          stepMatch(event.shiftKey ? -1 : 1)
        }
      }}
    >
      <div className="pd-tree-bar">
        <div className="pd-tree-search-group">
          <GlassInput
            size="sm"
            value={search}
            onValueChange={setSearch}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                stepMatch(event.shiftKey ? -1 : 1)
              } else if (event.key === 'Escape' && search) {
                event.preventDefault()
                setSearch('')
              }
            }}
            start={<Icon name="search" size={14} />}
            placeholder={searchOpts.regex ? '正则搜索…' : '搜索键名或值…'}
            clearLabel="清空搜索"
            aria-label="搜索树节点"
            aria-invalid={searchResult && !searchResult.ok ? true : undefined}
            spellCheck={false}
            className="w-56 max-w-full"
            inputClassName={searchOpts.regex ? 'font-mono text-[12.5px]' : ''}
          />

          <div className="pd-search-toggles" role="group" aria-label="搜索选项">
            <button
              type="button"
              className={`pd-search-toggle${searchOpts.caseSensitive ? ' is-on' : ''}`}
              aria-pressed={searchOpts.caseSensitive}
              title="区分大小写"
              aria-label="区分大小写"
              onClick={() => toggleSearchOpt('caseSensitive')}
            >
              Aa
            </button>
            <button
              type="button"
              className={`pd-search-toggle is-word${searchOpts.wholeWord ? ' is-on' : ''}`}
              aria-pressed={searchOpts.wholeWord}
              title="全字匹配"
              aria-label="全字匹配"
              onClick={() => toggleSearchOpt('wholeWord')}
            >
              <span>ab</span>
            </button>
            <button
              type="button"
              className={`pd-search-toggle${searchOpts.regex ? ' is-on' : ''}`}
              aria-pressed={searchOpts.regex}
              title="使用正则表达式"
              aria-label="使用正则表达式"
              onClick={() => toggleSearchOpt('regex')}
            >
              .*
            </button>
            <button
              type="button"
              className={`pd-search-toggle is-scope${searchOpts.scope !== 'all' ? ' is-on' : ''}`}
              aria-pressed={searchOpts.scope !== 'all'}
              title={scopeMeta.title}
              aria-label={scopeMeta.title}
              onClick={cycleSearchScope}
            >
              {scopeMeta.label}
            </button>
          </div>

          {searchResult && !searchResult.ok && (
            <span
              className="pd-tree-search-error"
              role="alert"
              title={searchResult.error}
            >
              正则有误
            </span>
          )}

          {searchResult?.ok && (
            <div className="pd-search-nav">
              <span className="pd-tree-search-count pd-tabular" aria-live="polite">
                {matchOrder.length > 0 ? `${safeMatchIdx + 1} / ${matchOrder.length}` : '0 处'}
              </span>
              <GlassButtonGroup
                size="sm"
                material="clear"
                disabled={matchOrder.length === 0}
                aria-label="匹配项导航"
              >
                <GlassButtonGroupItem
                  title="上一项 (Shift+Enter)"
                  aria-label="上一个匹配项"
                  disabled={matchOrder.length === 0}
                  onClick={() => stepMatch(-1)}
                >
                  <Icon name="chevronUp" size={14} />
                </GlassButtonGroupItem>
                <GlassButtonGroupItem
                  title="下一项 (Enter)"
                  aria-label="下一个匹配项"
                  disabled={matchOrder.length === 0}
                  onClick={() => stepMatch(1)}
                >
                  <Icon name="chevronDown" size={14} />
                </GlassButtonGroupItem>
              </GlassButtonGroup>
            </div>
          )}
        </div>

        <GlassButtonGroup size="sm" material="clear" aria-label="展开与折叠">
          <GlassButtonGroupItem title="全部展开" aria-label="全部展开" onClick={expandAll}>
            <Icon name="unfoldAll" size={14} />
            <span className="pd-hide-xs">展开</span>
          </GlassButtonGroupItem>
          <GlassButtonGroupItem title="全部折叠" aria-label="全部折叠" onClick={collapseAll}>
            <Icon name="foldAll" size={14} />
            <span className="pd-hide-xs">折叠</span>
          </GlassButtonGroupItem>
        </GlassButtonGroup>
      </div>

      <div
        className="pd-tree-scroll"
        ref={treeScrollRef}
        onScroll={handleTreeScroll}
        role="tree"
        aria-label="JSON 树形视图"
      >
        <div className="pd-tree-vstage" style={{ height: `${totalHeight}px` }}>
          {visibleSlice}
        </div>
      </div>

      <div className="pd-tree-foot">
        <span className="pd-tree-breadcrumb" title={formatJsonPath(selectedPath)}>
          {formatJsonPath(selectedPath)}
        </span>
        <span className="pd-tree-hint">点击键/值直接编辑 · 右键或点 ⋯ 更多操作</span>
      </div>

      {nodeMenu && (
        <Menu
          key={nodeMenu.nonce}
          open
          onOpenChange={(nextOpen) => {
            if (!nextOpen) {
              lastClosedRef.current = {
                pKey: nodeMenu.pKey,
                source: nodeMenu.source,
                at: Date.now(),
              }
              setNodeMenu(null)
            }
          }}
        >
          <MenuContent
            data-glass-skip=""
            anchor={nodeMenu.anchor}
            align={nodeMenu.align}
            sideOffset={nodeMenu.sideOffset}
            collisionPadding={12}
            render={
              <GlassCard
                {...SURFACE_CARD}
                className="pd-node-menu overflow-visible! rounded-3xl p-1.5 origin-(--transform-origin) transition-[opacity,scale] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] data-[ending-style]:duration-100 data-[ending-style]:scale-[0.97] data-[ending-style]:opacity-0 data-[starting-style]:scale-[0.97] data-[starting-style]:opacity-0 motion-reduce:scale-100!"
              />
            }
          >
            {(() => {
              const { path, nodeValue, pKey, siblingIndex, siblingCount, parentIsArray } = nodeMenu
              const type = getJsonType(nodeValue)
              const isContainer = type === 'object' || type === 'array'
              const isRoot = path.length === 0

              return (
                <div className="pd-node-menu-scroll">
                  {isContainer && (
                    <MenuItem
                      className="pd-node-menu-item"
                      onSelect={() => startAddChild(path, Array.isArray(nodeValue), pKey)}
                    >
                      <Icon name="plus" size={13} />
                      <span>{Array.isArray(nodeValue) ? '添加数组项' : '添加子字段'}</span>
                    </MenuItem>
                  )}

                  {!isRoot && (
                    <>
                      <MenuItem
                        className="pd-node-menu-item"
                        onSelect={() => startInsertSibling(path, 'before', parentIsArray, pKey)}
                      >
                        <Icon name="plus" size={13} />
                        <span>在上方插入</span>
                      </MenuItem>
                      <MenuItem
                        className="pd-node-menu-item"
                        onSelect={() => startInsertSibling(path, 'after', parentIsArray, pKey)}
                      >
                        <Icon name="plus" size={13} />
                        <span>在下方插入</span>
                      </MenuItem>
                    </>
                  )}

                  {(isContainer || !isRoot) && <MenuSeparator className="pd-node-menu-sep" />}

                  <div className="pd-node-menu-label">转换类型</div>
                  <div className="pd-node-menu-types">
                    {TYPE_OPTIONS.map((opt) => {
                      const isCurrent = opt.value === type
                      return (
                        <MenuItem
                          key={opt.value}
                          disabled={isCurrent}
                          className={`pd-node-type-chip${isCurrent ? ' is-current' : ''}`}
                          onSelect={() => onChange(setAtPath(value, path, changeNodeType(nodeValue, opt.value)))}
                        >
                          {opt.label}
                        </MenuItem>
                      )
                    })}
                  </div>

                  <MenuSeparator className="pd-node-menu-sep" />

                  {isContainer && (
                    <>
                      <MenuItem
                        className="pd-node-menu-item"
                        onSelect={() => {
                          onChange(sortContainerAtPath(value, path, 'asc'))
                          toast('已升序排列子节点')
                        }}
                      >
                        <Icon name="sort" size={13} />
                        <span>子节点升序</span>
                      </MenuItem>
                      <MenuItem
                        className="pd-node-menu-item"
                        onSelect={() => {
                          onChange(sortContainerAtPath(value, path, 'desc'))
                          toast('已降序排列子节点')
                        }}
                      >
                        <Icon name="sort" size={13} />
                        <span>子节点降序</span>
                      </MenuItem>
                    </>
                  )}

                  {!isRoot && siblingIndex > 0 && (
                    <MenuItem
                      className="pd-node-menu-item"
                      onSelect={() => onChange(moveNodeAtPath(value, path, 'up'))}
                    >
                      <Icon name="arrowUp" size={13} />
                      <span>上移</span>
                    </MenuItem>
                  )}

                  {!isRoot && siblingIndex < siblingCount - 1 && (
                    <MenuItem
                      className="pd-node-menu-item"
                      onSelect={() => onChange(moveNodeAtPath(value, path, 'down'))}
                    >
                      <Icon name="arrowDown" size={13} />
                      <span>下移</span>
                    </MenuItem>
                  )}

                  {!isRoot && (
                    <MenuItem
                      className="pd-node-menu-item"
                      onSelect={() => onChange(duplicateAtPath(value, path))}
                    >
                      <Icon name="duplicate" size={13} />
                      <span>复制节点</span>
                    </MenuItem>
                  )}

                  {!isRoot && (
                    <MenuItem
                      className="pd-node-menu-item"
                      onSelect={() => {
                        onChange(nodeValue)
                        toast('已提取为根节点（可撤销）')
                      }}
                    >
                      <Icon name="extract" size={13} />
                      <span>提取为根</span>
                    </MenuItem>
                  )}

                  <MenuItem
                    className="pd-node-menu-item"
                    onSelect={() => onChange(wrapAtPath(value, path, 'object'))}
                  >
                    <Icon name="braces" size={13} />
                    <span>包裹为对象 {'{}'}</span>
                  </MenuItem>
                  <MenuItem
                    className="pd-node-menu-item"
                    onSelect={() => onChange(wrapAtPath(value, path, 'array'))}
                  >
                    <Icon name="code" size={13} />
                    <span>包裹为数组 {'[]'}</span>
                  </MenuItem>

                  <MenuSeparator className="pd-node-menu-sep" />

                  <MenuItem
                    className="pd-node-menu-item"
                    onSelect={() => copyPath(path)}
                  >
                    <Icon name="path" size={13} />
                    <span>复制路径</span>
                  </MenuItem>
                  <MenuItem
                    className="pd-node-menu-item"
                    onSelect={() => copyValue(nodeValue, pKey)}
                  >
                    <Icon name="copy" size={13} />
                    <span>复制值</span>
                  </MenuItem>

                  {!isRoot && (
                    <>
                      <MenuSeparator className="pd-node-menu-sep" />
                      <MenuItem
                        destructive
                        className="pd-node-menu-item is-danger"
                        onSelect={() => onChange(deleteAtPath(value, path))}
                      >
                        <Icon name="trash" size={13} />
                        <span>删除</span>
                      </MenuItem>
                    </>
                  )}
                </div>
              )
            })()}
          </MenuContent>
        </Menu>
      )}
    </div>
  )
}

export default memo(JsonTreeEditor)
