import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import Icon from '../../components/Icon'
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassTabs,
} from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { Checkbox } from '@/components/liquid-glass/controls/Checkbox'
import { toast } from '@/components/liquid-glass/glass-toast'
import { useLocalStorage } from '../../lib/useLocalStorage'
import JsonPanel, { Mode } from '../json-editor/JsonPanel'
import type { JsonPanelHandle } from '../json-editor/JsonPanel'
import { compareJson, shortValue } from './engine'
import type { ArrayMode, DiffEntry, DiffOptions } from './engine'
import { ancestorPaths, buildRows } from './rows'
import type { Cell, Row } from './rows'
import { DIFF_SAMPLE_LEFT, DIFF_SAMPLE_RIGHT } from './samples'
import { SAMPLE_LEFT, SAMPLE_RIGHT } from '../json-editor/samples'

type Side = 'left' | 'right'

const TEXT_KEY: Record<Side, string> = {
  left: 'plasticine-tools:json-diff:left-text',
  right: 'plasticine-tools:json-diff:right-text',
}

const EDITOR_KEY: Record<Side, string> = {
  left: 'plasticine-tools:json-editor:left-text',
  right: 'plasticine-tools:json-editor:right-text',
}

const SIDE_NAME: Record<Side, string> = { left: '旧版本', right: '新版本' }

const ARRAY_OPTIONS: { value: ArrayMode; label: string }[] = [
  { value: 'key', label: '按字段配对' },
  { value: 'index', label: '按位置' },
  { value: 'unordered', label: '忽略顺序' },
]

const STATUS_LABEL: Record<DiffEntry['status'], string> = {
  changed: '修改',
  added: '新增',
  removed: '删除',
}

// 旧版本首次访问会写入示例。这里只用来识别并清掉老副本。
const LEGACY_SAMPLES = new Set([DIFF_SAMPLE_LEFT, DIFF_SAMPLE_RIGHT, SAMPLE_LEFT, SAMPLE_RIGHT])

function readStorage(key: string, fallback = '') {
  try {
    const stored = window.localStorage.getItem(key)
    if (!stored) return fallback
    if (LEGACY_SAMPLES.has(stored)) {
      window.localStorage.removeItem(key)
      return ''
    }
    return stored
  } catch {
    return fallback
  }
}

type Parsed = { state: 'empty' } | { state: 'ok'; value: unknown } | { state: 'error'; message: string }

function parse(text: string): Parsed {
  if (!text.trim()) return { state: 'empty' }
  try {
    return { state: 'ok', value: JSON.parse(text) }
  } catch (error) {
    return { state: 'error', message: error instanceof Error ? error.message : '无法解析' }
  }
}

function CellView({ cell, side }: { cell: Cell | null; side: Side }) {
  if (!cell) return <div className={`dv-cell dv-${side} is-void`} />
  return (
    <div
      className={`dv-cell dv-${side}${cell.tone ? ` tone-${cell.tone}` : ''}`}
      style={{ paddingLeft: `calc(${cell.indent} * 18px + 30px)` }}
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

/** Keep the end of long paths visible — the leaf is what tells changes apart. */
function tailPath(path: string, max = 36) {
  if (!path) return '(根)'
  return path.length > max ? `…${path.slice(path.length - max + 1)}` : path
}

const MARK: Record<string, string> = { changed: '~', added: '+', removed: '−' }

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

  const panels = { left: useRef<JsonPanelHandle>(null), right: useRef<JsonPanelHandle>(null) }
  const viewRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(TEXT_KEY.left, texts.left)
        window.localStorage.setItem(TEXT_KEY.right, texts.right)
      } catch {
        // storage unavailable — comparison still works in memory
      }
    }, 400)
    return () => window.clearTimeout(timer)
  }, [texts])

  const say = (text: string) => {
    toast(text)
  }

  const onLeftText = useCallback((text: string) => setTexts((t) => (t.left === text ? t : { ...t, left: text })), [])
  const onRightText = useCallback((text: string) => setTexts((t) => (t.right === text ? t : { ...t, right: text })), [])

  const deferredTexts = useDeferredValue(texts)
  const parsed = useMemo(
    () => ({ left: parse(deferredTexts.left), right: parse(deferredTexts.right) }),
    [deferredTexts],
  )

  const result = useMemo(() => {
    if (parsed.left.state !== 'ok' || parsed.right.state !== 'ok') return null
    return compareJson(parsed.left.value, parsed.right.value, options)
  }, [parsed, options])

  // A new comparison invalidates folds keyed by the old tree.
  useEffect(() => {
    setToggled(new Set())
    setOpenFolds(new Set())
    setActiveId(null)
  }, [result])

  const rows: Row[] = useMemo(
    () => (result ? buildRows(result.root, { toggled, openFolds, onlyDiff }) : []),
    [result, toggled, openFolds, onlyDiff],
  )

  const ancestors = useMemo(() => (result ? ancestorPaths(result.root) : new Map<string, string[]>()), [result])

  const entries = result?.entries ?? []
  const activeIndex = activeId ? entries.findIndex((entry) => entry.id === activeId) : -1

  const reveal = (id: string) => {
    const trail = ancestors.get(id) ?? []
    // Ancestors of a change are open by default, so un-toggle any the user closed.
    setToggled((current) => {
      if (!trail.some((path) => current.has(path))) return current
      const next = new Set(current)
      trail.forEach((path) => next.delete(path))
      return next
    })
    setActiveId(id)
  }

  useEffect(() => {
    if (!activeId) return
    const frame = requestAnimationFrame(() => {
      viewRef.current
        ?.querySelector(`[data-entry="${activeId}"]`)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    })
    return () => cancelAnimationFrame(frame)
  }, [activeId, rows])

  const step = (delta: number) => {
    if (entries.length === 0) return
    const base = activeIndex === -1 ? (delta > 0 ? -1 : 0) : activeIndex
    const next = (base + delta + entries.length) % entries.length
    reveal(entries[next].id)
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (target.closest('input, textarea, .cm-editor, [contenteditable="true"]')) return
      if (event.key === 'j' || event.key === 'n') step(1)
      if (event.key === 'k' || event.key === 'p') step(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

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
    const { left, right } = texts
    panels.left.current?.setText(right)
    panels.right.current?.setText(left)
    say('已交换左右两份 JSON')
  }

  const format = (side: Side) => {
    const value = parse(texts[side])
    if (value.state === 'ok') {
      panels[side].current?.setText(JSON.stringify(value.value, null, 2))
    }
  }

  const importFromEditor = () => {
    const left = readStorage(EDITOR_KEY.left, '')
    const right = readStorage(EDITOR_KEY.right, '')
    if (!left.trim() && !right.trim()) {
      say('JSON 编辑器里还没有内容')
      return
    }
    panels.left.current?.setText(left)
    panels.right.current?.setText(right)
    say('已带入 JSON 编辑器的左右两份文档')
  }

  const renderInput = (side: Side) => {
    const state = parse(texts[side]).state
    return (
      <section className="liquid-subsurface dd-input" aria-label={SIDE_NAME[side]}>
        <header className="dd-input-head">
          <span className="text-[13px] font-semibold text-slate-700 dark:text-slate-200">{SIDE_NAME[side]}</span>
          {state === 'error' && <span className="status-pill status-pill-error">解析错误</span>}
          {state === 'empty' && <span className="status-pill">空</span>}
          <span className="flex-1" />
          <GlassButtonGroup size="sm" material="clear" aria-label={`${SIDE_NAME[side]}操作`}>
            <GlassButtonGroupItem
              title="格式化"
              aria-label={`格式化${SIDE_NAME[side]}`}
              onClick={() => format(side)}
            >
              <Icon name="format" size={14} />
            </GlassButtonGroupItem>
            <GlassButtonGroupItem
              title="清空"
              aria-label={`清空${SIDE_NAME[side]}`}
              onClick={() => panels[side].current?.setText('')}
            >
              <Icon name="trash" size={14} />
            </GlassButtonGroupItem>
          </GlassButtonGroup>
        </header>
        <div className="dd-input-body">
          <JsonPanel
            ref={panels[side]}
            bare
            initialText={texts[side]}
            mode={Mode.text}
            label={SIDE_NAME[side]}
            onModeChange={() => undefined}
            onTextChange={side === 'left' ? onLeftText : onRightText}
          />
        </div>
      </section>
    )
  }

  const blocked = (['left', 'right'] as Side[]).find((side) => parsed[side].state !== 'ok')

  const renderResult = () => {
    if (blocked) {
      const state = parsed[blocked]
      return (
        <div className="dd-empty">
          <p className="m-0 text-[17px] font-semibold tracking-[-0.015em] text-slate-800 dark:text-slate-100">
            {state.state === 'empty' ? `在「${SIDE_NAME[blocked]}」里粘贴 JSON` : `「${SIDE_NAME[blocked]}」不是合法 JSON`}
          </p>
          {state.state === 'error' && (
            <p className="m-0 max-w-lg font-mono text-[12.5px] text-rose-600 dark:text-rose-400">{state.message}</p>
          )}
        </div>
      )
    }
    if (!result) return null

    if (entries.length === 0) {
      return (
        <div className="dd-same">
          <span className="dd-same-mark" aria-hidden="true">
            <Icon name="check" size={28} />
          </span>
          <p className="m-0 text-[18px] font-semibold tracking-[-0.015em] text-slate-900 dark:text-white">
            两份 JSON 完全一致
          </p>
          <p className="m-0 max-w-lg text-[13.5px] text-slate-500 dark:text-slate-400">
            比较了 {result.compared.toLocaleString()} 个值；键的先后顺序不算差异
            {options.arrayMode === 'unordered' ? '，数组也忽略了顺序' : ''}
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
                  style={{ paddingLeft: `calc(${row.indent} * 18px + 30px)` }}
                  onClick={() => openFold(row.foldKey)}
                >
                  ⋯ {row.count} 项相同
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
                onClick={toggle ? () => toggleNode(row.togglePath!) : row.entryId ? () => setActiveId(row.entryId!) : undefined}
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
            <span className="dd-list-count">{entries.length}</span>
          </div>
          <ol className="dd-list-items">
            {entries.map((entry, index) => (
              <li key={entry.id}>
                <button
                  type="button"
                  className={`dd-item${entry.id === activeId ? ' is-active' : ''}`}
                  onClick={() => reveal(entry.id)}
                >
                  <span className={`dd-badge badge-${entry.status}`}>{STATUS_LABEL[entry.status]}</span>
                  <span className="dd-item-path" title={entry.path}>
                    {tailPath(entry.path)}
                  </span>
                  <span className="dd-item-values">
                    {entry.status !== 'added' && <del>{shortValue(entry.left, 28)}</del>}
                    {entry.status === 'changed' && <span className="dd-arrow">→</span>}
                    {entry.status !== 'removed' && <ins>{shortValue(entry.right, 28)}</ins>}
                  </span>
                  <span className="dd-item-index">{index + 1}</span>
                </button>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    )
  }

  return (
    <div className={`dd${inputsOpen ? '' : ' inputs-closed'}`}>
      <div className="liquid-surface dd-inputs">
        <div className="dd-inputs-bar">
          <h1 className="m-0 text-[16px] font-semibold tracking-[-0.015em] whitespace-nowrap text-slate-900 dark:text-white">
            JSON 对比
          </h1>
          <span className="hidden truncate text-[13px] text-slate-500 sm:inline dark:text-slate-400">
            按结构比较，键的顺序不影响结果
          </span>
          <span className="flex-1" />
          <div className="flex items-center gap-2">
            <GlassButton
              size="sm"
              material="clear"
              icon={<Icon name="import" size={14} />}
              iconPosition="start"
              onClick={importFromEditor}
            >
              从编辑器带入
            </GlassButton>
            <GlassButton
              size="sm"
              material="clear"
              icon={<Icon name="swap" size={14} />}
              iconPosition="start"
              onClick={swap}
            >
              交换左右
            </GlassButton>
            <GlassButton
              size="sm"
              material="clear"
              aria-expanded={inputsOpen}
              icon={<Icon name={inputsOpen ? 'chevronUp' : 'chevronDown'} size={14} />}
              iconPosition="start"
              onClick={() => setInputsOpen(!inputsOpen)}
            >
              {inputsOpen ? '收起输入' : '编辑输入'}
            </GlassButton>
          </div>
        </div>
        <div className="dd-inputs-grid">
          {renderInput('left')}
          {renderInput('right')}
        </div>
      </div>

      <section className="liquid-surface dd-result" aria-label="对比结果">
        <header className="dd-toolbar">
          <div className="dd-counts" aria-live="polite">
            {result && entries.length > 0 ? (
              <>
                <span className="dd-total text-slate-900 dark:text-white">
                  <b>{entries.length}</b> 处差异
                </span>
                {result.counts.changed > 0 && <span className="dd-count count-changed">修改 {result.counts.changed}</span>}
                {result.counts.added > 0 && <span className="dd-count count-added">新增 {result.counts.added}</span>}
                {result.counts.removed > 0 && <span className="dd-count count-removed">删除 {result.counts.removed}</span>}
              </>
            ) : (
              <span className="dd-total text-slate-600 dark:text-slate-300">{result ? '无差异' : '等待输入'}</span>
            )}
          </div>

          <div className="dd-options">
            <span className="text-[12.5px] font-medium text-slate-500 dark:text-slate-400">数组</span>
            <GlassTabs
              size="sm"
              aria-label="数组比较方式"
              options={ARRAY_OPTIONS}
              value={options.arrayMode}
              onValueChange={(arrayMode) => setOptions({ ...options, arrayMode })}
              highlightClassName="bg-white/95 dark:bg-white/18"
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
                placeholder={result?.matchedKeys.length ? `自动：${result.matchedKeys.join(', ')}` : '自动识别字段'}
                clearLabel="清空配对字段"
                aria-label="用于配对数组项的字段，多个用逗号分隔"
                title="用于配对数组项的字段，多个用逗号分隔；留空时自动识别 id、uniqKey、name 等"
                spellCheck={false}
                className="w-44"
                inputClassName="font-mono text-[12px]"
              />
            )}
            <div className="dd-checks">
              <Checkbox
                size="sm"
                label='1 与 "1" 视为相同'
                color="#007aff"
                checked={options.loose}
                onChange={(loose) => setOptions({ ...options, loose })}
              />
              <Checkbox
                size="sm"
                label="折叠相同内容"
                color="#007aff"
                checked={onlyDiff}
                onChange={setOnlyDiff}
              />
            </div>
          </div>

          <div className="dd-nav">
            <span className="dd-nav-pos">
              {entries.length ? `${activeIndex === -1 ? '–' : activeIndex + 1} / ${entries.length}` : ''}
            </span>
            <GlassButtonGroup size="sm" material="clear" disabled={!entries.length} aria-label="差异跳转">
              <GlassButtonGroupItem
                title="上一处 (K)"
                aria-label="上一处差异"
                disabled={!entries.length}
                onClick={() => step(-1)}
                className="text-slate-700 dark:text-slate-200"
              >
                <Icon name="chevronUp" size={15} />
              </GlassButtonGroupItem>
              <GlassButtonGroupItem
                title="下一处 (J)"
                aria-label="下一处差异"
                disabled={!entries.length}
                onClick={() => step(1)}
                className="text-slate-700 dark:text-slate-200"
              >
                <Icon name="chevronDown" size={15} />
              </GlassButtonGroupItem>
            </GlassButtonGroup>
          </div>
        </header>
        <div className="dd-result-body">{renderResult()}</div>
      </section>
    </div>
  )
}
