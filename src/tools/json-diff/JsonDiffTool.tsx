import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassTabs,
} from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { Checkbox } from '@/components/liquid-glass/controls/Checkbox'
import { toast } from '@/components/liquid-glass/glass-toast'
import Icon from '../../components/Icon'
import { useLocalStorage } from '../../lib/useLocalStorage'
import JsonCodeEditor from '../json-editor/JsonCodeEditor'
import { parseJson } from '../json-editor/jsonUtils'
import { SAMPLE_LEFT, SAMPLE_RIGHT } from '../json-editor/samples'
import { compareJson, shortValue } from './engine'
import type { ArrayMode, DiffEntry, DiffOptions } from './engine'
import { ancestorPaths, buildRows } from './rows'
import type { Cell, Row } from './rows'
import { DIFF_SAMPLE_LEFT, DIFF_SAMPLE_RIGHT } from './samples'

type Side = 'left' | 'right'

const TEXT_KEY: Record<Side, string> = {
  left: 'plasticine-tools:json-diff:left-text',
  right: 'plasticine-tools:json-diff:right-text',
}

const EDITOR_KEY = 'plasticine-tools:json-editor:left-text'
const SIDE_NAME: Record<Side, string> = { left: '旧版本', right: '新版本' }

const ARRAY_OPTIONS: { value: ArrayMode; label: string }[] = [
  { value: 'key', label: '按字段' },
  { value: 'index', label: '按位置' },
  { value: 'unordered', label: '忽略顺序' },
]

const STATUS_LABEL: Record<DiffEntry['status'], string> = {
  changed: '修改',
  added: '新增',
  removed: '删除',
}

const MARK: Record<string, string> = { changed: '~', added: '+', removed: '−' }
const LEGACY_SAMPLES = new Set([DIFF_SAMPLE_LEFT, DIFF_SAMPLE_RIGHT, SAMPLE_LEFT, SAMPLE_RIGHT])

function readStorage(key: string): string {
  try {
    const stored = window.localStorage.getItem(key)
    if (!stored) return ''
    if (LEGACY_SAMPLES.has(stored)) {
      window.localStorage.removeItem(key)
      return ''
    }
    return stored
  } catch {
    return ''
  }
}

function tailPath(path: string, max = 34) {
  if (!path) return '(根)'
  return path.length > max ? `…${path.slice(path.length - max + 1)}` : path
}

function CellView({ cell, side }: { cell: Cell | null; side: Side }) {
  if (!cell) return <div className={`dv-cell dv-${side} is-void`} />
  return (
    <div
      className={`dv-cell dv-${side}${cell.tone ? ` tone-${cell.tone}` : ''}`}
      style={{ paddingLeft: `calc(${cell.indent} * 16px + 26px)` }}
    >
      {cell.label !== undefined &&
        (cell.labelKind === 'hint' ? (
          <span className="dv-label dv-label-hint">{cell.label}</span>
        ) : (
          <>
            <span className={`dv-label dv-label-${cell.labelKind}`}>{cell.label}</span>
            <span className="dv-colon">:</span>
          </>
        ))}
      <span className="dv-text">{cell.text}</span>
      {cell.note && <span className="dv-note">{cell.note}</span>}
    </div>
  )
}

export default function JsonDiffTool() {
  const [texts, setTexts] = useState<Record<Side, string>>(() => ({
    left: readStorage(TEXT_KEY.left),
    right: readStorage(TEXT_KEY.right),
  }))
  const [options, setOptions] = useLocalStorage<DiffOptions>('json-diff:options', {
    arrayMode: 'key',
    matchKeys: [],
    loose: false,
  })
  const [onlyDiff, setOnlyDiff] = useLocalStorage('json-diff:only-diff', true)
  const [inputsOpen, setInputsOpen] = useLocalStorage('json-diff:inputs-open', true)
  const [keyDraft, setKeyDraft] = useState(options.matchKeys.join(', '))
  const [toggled, setToggled] = useState<Set<string>>(() => new Set())
  const [openFolds, setOpenFolds] = useState<Set<string>>(() => new Set())
  const [activeId, setActiveId] = useState<string | null>(null)

  const viewRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(TEXT_KEY.left, texts.left)
        window.localStorage.setItem(TEXT_KEY.right, texts.right)
      } catch {
        // ignore storage errors
      }
    }, 350)
    return () => window.clearTimeout(timer)
  }, [texts])

  const setSideText = useCallback((side: Side, value: string) => {
    setTexts((prev) => (prev[side] === value ? prev : { ...prev, [side]: value }))
  }, [])

  const deferredTexts = useDeferredValue(texts)
  const parsed = useMemo(
    () => ({ left: parseJson(deferredTexts.left), right: parseJson(deferredTexts.right) }),
    [deferredTexts],
  )

  const result = useMemo(() => {
    if (parsed.left.state !== 'ok' || parsed.right.state !== 'ok') return null
    return compareJson(parsed.left.value, parsed.right.value, options)
  }, [parsed, options])

  useEffect(() => {
    setToggled(new Set())
    setOpenFolds(new Set())
    setActiveId(null)
  }, [result])

  const rows: Row[] = useMemo(
    () => (result ? buildRows(result.root, { toggled, openFolds, onlyDiff }) : []),
    [result, toggled, openFolds, onlyDiff],
  )

  const ancestors = useMemo(
    () => (result ? ancestorPaths(result.root) : new Map<string, string[]>()),
    [result],
  )

  const entries = result?.entries ?? []
  const activeIndex = activeId ? entries.findIndex((entry) => entry.id === activeId) : -1

  const reveal = useCallback(
    (id: string) => {
      const trail = ancestors.get(id) ?? []
      setToggled((current) => {
        if (!trail.some((path) => current.has(path))) return current
        const next = new Set(current)
        trail.forEach((path) => next.delete(path))
        return next
      })
      setActiveId(id)
    },
    [ancestors],
  )

  useEffect(() => {
    if (!activeId) return
    const frame = requestAnimationFrame(() => {
      viewRef.current
        ?.querySelector(`[data-entry="${activeId}"]`)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    })
    return () => cancelAnimationFrame(frame)
  }, [activeId, rows])

  const step = useCallback(
    (delta: number) => {
      if (entries.length === 0) return
      const base = activeIndex === -1 ? (delta > 0 ? -1 : 0) : activeIndex
      const next = (base + delta + entries.length) % entries.length
      reveal(entries[next].id)
    },
    [entries, activeIndex, reveal],
  )

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (target.closest('input, textarea, select')) return
      if (event.key === 'j' || event.key === 'n') step(1)
      if (event.key === 'k' || event.key === 'p') step(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step])

  const toggleNode = (path: string) =>
    setToggled((current) => {
      const next = new Set(current)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })

  const openFold = (key: string) => setOpenFolds((current) => new Set(current).add(key))

  const commitKeys = (raw = keyDraft) => {
    const keys = raw
      .split(/[,，\s]+/)
      .map((key) => key.trim())
      .filter(Boolean)
    setKeyDraft(keys.join(', '))
    if (keys.join() !== options.matchKeys.join()) setOptions({ ...options, matchKeys: keys })
  }

  const swap = () => {
    setTexts((prev) => ({ left: prev.right, right: prev.left }))
    toast('已交换左右两份 JSON')
  }

  const formatSide = (side: Side) => {
    const p = parseJson(texts[side])
    if (p.state === 'ok') setSideText(side, JSON.stringify(p.value, null, 2))
  }

  const importFromEditor = () => {
    const doc = readStorage(EDITOR_KEY)
    if (!doc.trim()) {
      toast('JSON 编辑器里还没有内容')
      return
    }
    setSideText('left', doc)
    toast('已将编辑器内容带入「旧版本」')
  }

  const loadSample = () => {
    setTexts({ left: DIFF_SAMPLE_LEFT, right: DIFF_SAMPLE_RIGHT })
  }

  const blocked = (['left', 'right'] as Side[]).find((side) => parsed[side].state !== 'ok')

  const renderInput = (side: Side) => {
    const state = parsed[side]
    return (
      <section className="dd-input-pane" aria-label={SIDE_NAME[side]}>
        <header className="dd-input-head">
          <span className="dd-input-title">{SIDE_NAME[side]}</span>
          {state.state === 'error' && <span className="pd-text-danger">语法错误</span>}
          <span className="pd-spacer" />
          <button
            type="button"
            className="pd-btn-ghost"
            onClick={() => formatSide(side)}
            disabled={state.state !== 'ok'}
            title={`格式化${SIDE_NAME[side]}`}
            aria-label={`格式化${SIDE_NAME[side]}`}
          >
            <Icon name="format" size={14} />
          </button>
          <button
            type="button"
            className="pd-btn-ghost"
            onClick={() => setSideText(side, '')}
            disabled={!texts[side]}
            title={`清空${SIDE_NAME[side]}`}
            aria-label={`清空${SIDE_NAME[side]}`}
          >
            <Icon name="trash" size={14} />
          </button>
        </header>
        <div className="dd-input-body">
          <JsonCodeEditor
            compact
            value={texts[side]}
            onChange={(val) => setSideText(side, val)}
            placeholder={`粘贴${SIDE_NAME[side]} JSON…`}
            ariaLabel={SIDE_NAME[side]}
            error={state.state === 'error' ? state : null}
          />
        </div>
      </section>
    )
  }

  const renderResult = () => {
    if (blocked) {
      const state = parsed[blocked]
      return (
        <div className="pd-empty-state">
          <p className="pd-empty-title">
            {state.state === 'empty'
              ? `在「${SIDE_NAME[blocked]}」中粘贴 JSON`
              : `「${SIDE_NAME[blocked]}」不是合法 JSON`}
          </p>
          {state.state === 'error' ? (
            <p className="pd-empty-desc pd-mono is-error">{state.message}</p>
          ) : (
            <div className="pd-empty-actions">
              <GlassButton
                size="sm"
                material="tinted"
                className="pd-accent-glass-btn"
                onClick={loadSample}
              >
                载入对比示例
              </GlassButton>
            </div>
          )}
        </div>
      )
    }

    if (!result) return null

    if (entries.length === 0) {
      return (
        <div className="pd-empty-state">
          <p className="pd-empty-title is-success">两份 JSON 完全一致</p>
          <p className="pd-empty-desc">
            已比较 {result.compared.toLocaleString()} 个值；键顺序不算差异
            {options.arrayMode === 'unordered' ? '，数组忽略顺序' : ''}
            {options.loose ? '，1 与 "1" 视为相同' : ''}
          </p>
        </div>
      )
    }

    return (
      <div className="dd-split">
        <div className="dv" ref={viewRef} role="table" aria-label="差异对照">
          <div className="dv-head" role="row">
            <span>{SIDE_NAME.left}</span>
            <span>{SIDE_NAME.right}</span>
          </div>
          {rows.map((row) => {
            if (row.kind === 'fold') {
              return (
                <button
                  key={row.key}
                  type="button"
                  className="dv-fold"
                  style={{ paddingLeft: `calc(${row.indent} * 16px + 26px)` }}
                  onClick={() => openFold(row.foldKey)}
                >
                  ⋯ 展开 {row.count} 项相同内容
                </button>
              )
            }
            const toggle = row.togglePath !== undefined
            return (
              <div
                key={row.key}
                role="row"
                className={`dv-row is-${row.status}${toggle ? ' is-toggle' : ''}${row.entryId && row.entryId === activeId ? ' is-active' : ''}`}
                data-entry={row.entryId}
                onClick={
                  toggle
                    ? () => toggleNode(row.togglePath!)
                    : row.entryId
                      ? () => setActiveId(row.entryId!)
                      : undefined
                }
              >
                {toggle && (
                  <span className={`dv-caret${row.open ? ' is-open' : ''}`} aria-hidden="true">
                    <Icon name="caret" size={12} />
                  </span>
                )}
                {(['left', 'right'] as Side[]).map((side) => {
                  const cell = row[side]
                  return (
                    <div key={side} className="dv-side">
                      <span className="dv-mark" aria-hidden="true">
                        {cell?.tone ? MARK[cell.tone] : ''}
                      </span>
                      <CellView cell={cell} side={side} />
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>

        <aside className="dd-list" aria-label="差异清单">
          <div className="dd-list-head">
            <span>差异清单</span>
            <span className="pd-tabular">{entries.length}</span>
          </div>
          <ol className="dd-list-items">
            {entries.map((entry, index) => (
              <li key={entry.id}>
                <button
                  type="button"
                  className={`dd-item${entry.id === activeId ? ' is-active' : ''}`}
                  onClick={() => reveal(entry.id)}
                >
                  <span className={`dd-tag is-${entry.status}`}>{STATUS_LABEL[entry.status]}</span>
                  <span className="dd-item-path" title={entry.path}>
                    {tailPath(entry.path)}
                  </span>
                  <span className="dd-item-index pd-tabular">{index + 1}</span>
                  <span className="dd-item-values">
                    {entry.status !== 'added' && <del>{shortValue(entry.left, 24)}</del>}
                    {entry.status === 'changed' && <span className="dd-arrow">→</span>}
                    {entry.status !== 'removed' && <ins>{shortValue(entry.right, 24)}</ins>}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    )
  }

  return (
    <div className="pd-workspace-shell">
      <div className="pd-glass-surface pd-workspace dd-workspace">
        <header className="pd-toolbar">
          <div className="dd-counts" aria-live="polite">
            {result && entries.length > 0 ? (
              <>
                <span className="dd-total pd-tabular">
                  <strong>{entries.length}</strong> 处差异
                </span>
                {result.counts.changed > 0 && (
                  <span className="dd-stat is-changed pd-tabular">修改 {result.counts.changed}</span>
                )}
                {result.counts.added > 0 && (
                  <span className="dd-stat is-added pd-tabular">新增 {result.counts.added}</span>
                )}
                {result.counts.removed > 0 && (
                  <span className="dd-stat is-removed pd-tabular">删除 {result.counts.removed}</span>
                )}
              </>
            ) : (
              <span className="dd-total-muted">{result ? '无差异' : '等待输入'}</span>
            )}
          </div>

          <span className="pd-spacer" />

          <GlassButtonGroup size="sm" material="clear" aria-label="输入操作">
            <GlassButtonGroupItem
              title="从 JSON 编辑器带入"
              aria-label="从编辑器带入"
              onClick={importFromEditor}
            >
              <Icon name="import" size={14} />
              <span className="pd-hide-sm">带入</span>
            </GlassButtonGroupItem>
            <GlassButtonGroupItem title="交换左右" aria-label="交换左右" onClick={swap}>
              <Icon name="swap" size={14} />
              <span className="pd-hide-sm">交换</span>
            </GlassButtonGroupItem>
            <GlassButtonGroupItem
              title={inputsOpen ? '收起输入区' : '展开输入区'}
              aria-label={inputsOpen ? '收起输入区' : '展开输入区'}
              aria-expanded={inputsOpen}
              onClick={() => setInputsOpen(!inputsOpen)}
            >
              <Icon name={inputsOpen ? 'chevronUp' : 'chevronDown'} size={14} />
              <span>{inputsOpen ? '收起输入' : '展开输入'}</span>
            </GlassButtonGroupItem>
          </GlassButtonGroup>
        </header>

        {inputsOpen && (
          <div className="dd-inputs-grid">
            {renderInput('left')}
            {renderInput('right')}
          </div>
        )}

        <div className="dd-options-bar">
          <div className="dd-options-left">
            <span className="dd-opt-label">数组</span>
            <GlassTabs
              size="sm"
              aria-label="数组比较方式"
              options={ARRAY_OPTIONS}
              value={options.arrayMode}
              onValueChange={(arrayMode) => setOptions({ ...options, arrayMode })}
              className="pd-glass-track"
              highlightClassName="bg-white/95 shadow-sm dark:bg-white/20"
            />

            {options.arrayMode === 'key' && (
              <GlassInput
                size="sm"
                value={keyDraft}
                onValueChange={(next) => {
                  setKeyDraft(next)
                  if (next === '') commitKeys('')
                }}
                onBlur={() => commitKeys()}
                onKeyDown={(event) => event.key === 'Enter' && commitKeys()}
                placeholder={
                  result?.matchedKeys.length ? `自动：${result.matchedKeys.join(', ')}` : '配对字段（默认自动）'
                }
                clearLabel="清空配对字段"
                aria-label="用于配对数组项的字段，多个用逗号分隔"
                spellCheck={false}
                className="w-48"
                inputClassName="font-mono text-[12px]"
              />
            )}

            <Checkbox
              size="sm"
              label='1 与 "1" 视为相同'
              checked={options.loose}
              onChange={(loose) => setOptions({ ...options, loose })}
            />

            <Checkbox
              size="sm"
              label="折叠相同"
              checked={onlyDiff}
              onChange={setOnlyDiff}
            />
          </div>

          <div className="dd-nav">
            {entries.length > 0 && (
              <span className="dd-nav-pos pd-tabular">
                {activeIndex === -1 ? '–' : activeIndex + 1} / {entries.length}
              </span>
            )}
            <GlassButtonGroup size="sm" material="clear" disabled={!entries.length} aria-label="差异跳转">
              <GlassButtonGroupItem
                title="上一处 (K)"
                aria-label="上一处差异"
                disabled={!entries.length}
                onClick={() => step(-1)}
              >
                <Icon name="chevronUp" size={14} />
              </GlassButtonGroupItem>
              <GlassButtonGroupItem
                title="下一处 (J)"
                aria-label="下一处差异"
                disabled={!entries.length}
                onClick={() => step(1)}
              >
                <Icon name="chevronDown" size={14} />
              </GlassButtonGroupItem>
            </GlassButtonGroup>
          </div>
        </div>

        <section className="dd-result-body" aria-label="对比结果">
          {renderResult()}
        </section>
      </div>
    </div>
  )
}
