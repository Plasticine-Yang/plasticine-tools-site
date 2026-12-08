import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassTabs,
} from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { toast } from '@/components/liquid-glass/glass-toast'
import Icon from '../../components/Icon'
import { useCopy } from '../../lib/useCopy'
import { useLocalStorage } from '../../lib/useLocalStorage'
import JsonCodeEditor from './JsonCodeEditor'
import JsonTreeEditor from './JsonTreeEditor'
import { countNodes, formatBytes, parseJson, sortKeysDeep } from './jsonUtils'
import type { JsonValue } from './jsonUtils'
import { SAMPLE_LEFT, SAMPLE_RIGHT } from './samples'

type ViewMode = 'split' | 'code' | 'tree'

const TEXT_KEY = 'plasticine-tools:json-editor:left-text'
const LEGACY_SAMPLES = new Set([SAMPLE_LEFT, SAMPLE_RIGHT])
const MAX_HISTORY_DEFAULT = 50
const MAX_HISTORY_LARGE = 20
const LARGE_TEXT_THRESHOLD = 8_000
const LARGE_HISTORY_THRESHOLD = 150_000
const MAX_PERSIST_CHARS = 1_500_000
const PARSE_DEBOUNCE_MS = 220
const TYPING_COALESCE_MS = 700
const PERSIST_DEBOUNCE_MS = 900

const VIEW_OPTIONS: { value: ViewMode; label: string; icon: ReactNode }[] = [
  { value: 'split', label: '分栏', icon: <Icon name="split" size={14} /> },
  { value: 'code', label: '文本', icon: <Icon name="code" size={14} /> },
  { value: 'tree', label: '树形', icon: <Icon name="tree" size={14} /> },
]

function readInitialText(): string {
  try {
    const stored = window.localStorage.getItem(TEXT_KEY)
    if (!stored) return ''
    if (LEGACY_SAMPLES.has(stored)) {
      window.localStorage.removeItem(TEXT_KEY)
      return ''
    }
    return stored
  } catch {
    return ''
  }
}

export default function JsonEditorTool() {
  const [view, setView] = useLocalStorage<ViewMode>('json-editor:view-mode', 'split')
  const [initialText] = useState<string>(readInitialText)
  const [text, setTextState] = useState<string>(initialText)
  const [syncedText, setSyncedText] = useState<string>(initialText)
  const [history, setHistory] = useState<string[]>(() => [initialText])
  const [cursor, setCursor] = useState(0)
  const [transformOpen, setTransformOpen] = useState(false)
  const [transformExpr, setTransformExpr] = useState('data')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const cursorRef = useRef(0)
  const lastHistoryMetaRef = useRef<{ at: number; kind: 'typing' | 'discrete' }>({
    at: 0,
    kind: 'discrete',
  })
  const parseTimerRef = useRef<number | null>(null)
  const { copy, copiedId } = useCopy()

  cursorRef.current = cursor

  const pushHistory = useCallback((next: string, kind: 'typing' | 'discrete') => {
    const now = Date.now()
    const limit = next.length > LARGE_HISTORY_THRESHOLD ? MAX_HISTORY_LARGE : MAX_HISTORY_DEFAULT
    const shouldCoalesce =
      kind === 'typing' &&
      lastHistoryMetaRef.current.kind === 'typing' &&
      now - lastHistoryMetaRef.current.at < TYPING_COALESCE_MS
    lastHistoryMetaRef.current = { at: now, kind }

    const currentCursor = cursorRef.current
    setHistory((prev) => {
      const sliced = prev.slice(0, currentCursor + 1)
      if (sliced[sliced.length - 1] === next) return prev
      if (shouldCoalesce && sliced.length > 1) {
        const replaced = sliced.slice()
        replaced[replaced.length - 1] = next
        return replaced
      }
      const appended = [...sliced, next]
      const trimmed = appended.length > limit ? appended.slice(appended.length - limit) : appended
      const nextCursor = trimmed.length - 1
      cursorRef.current = nextCursor
      setCursor(nextCursor)
      return trimmed
    })
  }, [])

  const commitText = useCallback(
    (next: string) => {
      if (parseTimerRef.current !== null) {
        window.clearTimeout(parseTimerRef.current)
        parseTimerRef.current = null
      }
      setTextState(next)
      setSyncedText(next)
      pushHistory(next, 'discrete')
    },
    [pushHistory],
  )

  const handleCodeChange = useCallback(
    (next: string) => {
      setTextState(next)
      pushHistory(next, 'typing')

      if (parseTimerRef.current !== null) {
        window.clearTimeout(parseTimerRef.current)
        parseTimerRef.current = null
      }

      if (next.length <= LARGE_TEXT_THRESHOLD) {
        setSyncedText(next)
      } else {
        parseTimerRef.current = window.setTimeout(() => {
          parseTimerRef.current = null
          setSyncedText(next)
        }, PARSE_DEBOUNCE_MS)
      }
    },
    [pushHistory],
  )

  useEffect(() => {
    return () => {
      if (parseTimerRef.current !== null) window.clearTimeout(parseTimerRef.current)
    }
  }, [])

  const canUndo = cursor > 0
  const canRedo = cursor < history.length - 1

  const undo = useCallback(() => {
    if (!canUndo) return
    if (parseTimerRef.current !== null) {
      window.clearTimeout(parseTimerRef.current)
      parseTimerRef.current = null
    }
    const nextCursor = cursor - 1
    const snap = history[nextCursor]
    cursorRef.current = nextCursor
    lastHistoryMetaRef.current = { at: 0, kind: 'discrete' }
    setCursor(nextCursor)
    setTextState(snap)
    setSyncedText(snap)
  }, [canUndo, cursor, history])

  const redo = useCallback(() => {
    if (!canRedo) return
    if (parseTimerRef.current !== null) {
      window.clearTimeout(parseTimerRef.current)
      parseTimerRef.current = null
    }
    const nextCursor = cursor + 1
    const snap = history[nextCursor]
    cursorRef.current = nextCursor
    lastHistoryMetaRef.current = { at: 0, kind: 'discrete' }
    setCursor(nextCursor)
    setTextState(snap)
    setSyncedText(snap)
  }, [canRedo, cursor, history])

  useEffect(() => {
    if (syncedText.length > MAX_PERSIST_CHARS) return
    let idleId: number | null = null
    const timer = window.setTimeout(() => {
      const write = () => {
        try {
          window.localStorage.setItem(TEXT_KEY, syncedText)
        } catch {
          // ignore storage quota errors
        }
      }
      const ric = (window as Window & { requestIdleCallback?: (cb: () => void) => number })
        .requestIdleCallback
      if (typeof ric === 'function') {
        idleId = ric(write)
      } else {
        write()
      }
    }, PERSIST_DEBOUNCE_MS)
    return () => {
      window.clearTimeout(timer)
      const cic = (window as Window & { cancelIdleCallback?: (id: number) => void })
        .cancelIdleCallback
      if (idleId !== null && typeof cic === 'function') cic(idleId)
    }
  }, [syncedText])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return
      const target = event.target as HTMLElement
      if (target.closest('input, textarea')) return
      if (event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undo, redo])

  const parsed = useMemo(() => parseJson(syncedText), [syncedText])
  const nodeCount = useMemo(
    () => (parsed.state === 'ok' ? countNodes(parsed.value) : 0),
    [parsed],
  )
  const byteSize = useMemo(() => formatBytes(syncedText), [syncedText])

  const transformPreview = useMemo(() => {
    if (!transformOpen || parsed.state !== 'ok') return null
    try {
      const fn = new Function('data', `return (${transformExpr})`) as (data: JsonValue) => unknown
      const out = fn(structuredClone(parsed.value))
      if (out === undefined) return { ok: false as const, error: '表达式返回了 undefined' }
      return { ok: true as const, text: JSON.stringify(out, null, 2) }
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : '表达式执行失败' }
    }
  }, [transformOpen, parsed, transformExpr])

  const handleTreeChange = useCallback(
    (nextValue: JsonValue) => {
      commitText(JSON.stringify(nextValue, null, 2))
    },
    [commitText],
  )

  const formatDoc = () => {
    if (parsed.state !== 'ok') {
      toast('当前不是合法 JSON，无法格式化')
      return
    }
    commitText(JSON.stringify(parsed.value, null, 2))
    toast('已格式化')
  }

  const minifyDoc = () => {
    if (parsed.state !== 'ok') {
      toast('当前不是合法 JSON，无法压缩')
      return
    }
    commitText(JSON.stringify(parsed.value))
    toast('已压缩')
  }

  const sortDoc = () => {
    if (parsed.state !== 'ok') {
      toast('当前不是合法 JSON，无法排序')
      return
    }
    commitText(JSON.stringify(sortKeysDeep(parsed.value), null, 2))
    toast('已按字母顺序排列键名')
  }

  const toggleEscape = () => {
    if (!text.trim()) return
    // If the entire document is a JSON-encoded string containing JSON, unescape it; otherwise escape it.
    if (parsed.state === 'ok' && typeof parsed.value === 'string') {
      const inner = parseJson(parsed.value)
      if (inner.state === 'ok') {
        commitText(JSON.stringify(inner.value, null, 2))
        toast('已反转义为 JSON')
        return
      }
      commitText(parsed.value)
      toast('已反转义')
      return
    }
    commitText(JSON.stringify(text))
    toast('已转义为 JSON 字符串')
  }

  const copyDoc = () => {
    if (!text) return
    void copy(text, 'doc')
    toast('已复制 JSON')
  }

  const downloadDoc = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'document.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  const openFile = async (file: File | undefined) => {
    if (!file) return
    const content = await file.text()
    commitText(content)
    toast(`已导入 ${file.name}`)
  }

  const loadSample = () => {
    commitText(SAMPLE_LEFT)
  }

  const showCode = view === 'split' || view === 'code'
  const showTree = view === 'split' || view === 'tree'

  return (
    <div className="pd-workspace-shell">
      <div className="pd-glass-surface pd-workspace">
        <header className="pd-toolbar">
          <GlassTabs
            size="sm"
            aria-label="视图切换"
            options={VIEW_OPTIONS}
            value={view}
            onValueChange={setView}
            className="pd-glass-track"
            highlightClassName="bg-white/95 shadow-sm dark:bg-white/20"
          />

          <GlassButtonGroup size="sm" material="clear" aria-label="格式化与转换">
            <GlassButtonGroupItem
              title="格式化 JSON"
              aria-label="格式化 JSON"
              disabled={parsed.state !== 'ok'}
              onClick={formatDoc}
            >
              <Icon name="format" size={14} />
              <span className="pd-hide-sm">格式化</span>
            </GlassButtonGroupItem>
            <GlassButtonGroupItem
              title="压缩为单行"
              aria-label="压缩为单行"
              disabled={parsed.state !== 'ok'}
              onClick={minifyDoc}
            >
              <Icon name="minify" size={14} />
              <span className="pd-hide-sm">压缩</span>
            </GlassButtonGroupItem>
            <GlassButtonGroupItem
              title="按键名排序"
              aria-label="按键名排序"
              disabled={parsed.state !== 'ok'}
              onClick={sortDoc}
            >
              <Icon name="sort" size={14} />
              <span className="pd-hide-sm">排序</span>
            </GlassButtonGroupItem>
            <GlassButtonGroupItem
              title="转义 / 反转义"
              aria-label="转义或反转义"
              disabled={!text.trim()}
              onClick={toggleEscape}
            >
              <Icon name="escape" size={14} />
              <span className="pd-hide-md">转义</span>
            </GlassButtonGroupItem>
            <GlassButtonGroupItem
              title="JS 表达式筛选与转换"
              aria-label="筛选与转换"
              disabled={parsed.state !== 'ok'}
              onClick={() => setTransformOpen((v) => !v)}
            >
              <Icon name="wand" size={14} />
              <span className="pd-hide-md">转换</span>
            </GlassButtonGroupItem>
          </GlassButtonGroup>

          <span className="pd-spacer" />

          <GlassButtonGroup size="sm" material="clear" aria-label="文档与历史操作">
            <GlassButtonGroupItem
              title="撤销 (Cmd+Z)"
              aria-label="撤销"
              disabled={!canUndo}
              onClick={undo}
            >
              <Icon name="undo" size={14} />
            </GlassButtonGroupItem>
            <GlassButtonGroupItem
              title="重做 (Cmd+Shift+Z)"
              aria-label="重做"
              disabled={!canRedo}
              onClick={redo}
            >
              <Icon name="redo" size={14} />
            </GlassButtonGroupItem>
            <GlassButtonGroupItem
              title="导入 JSON 文件"
              aria-label="导入 JSON 文件"
              onClick={() => fileInputRef.current?.click()}
            >
              <Icon name="open" size={14} />
            </GlassButtonGroupItem>
            <GlassButtonGroupItem
              title="导出为 .json"
              aria-label="导出为 .json"
              disabled={!text}
              onClick={downloadDoc}
            >
              <Icon name="download" size={14} />
            </GlassButtonGroupItem>
            <GlassButtonGroupItem
              title="复制全文"
              aria-label="复制全文"
              disabled={!text}
              onClick={copyDoc}
            >
              <Icon name={copiedId === 'doc' ? 'check' : 'copy'} size={14} />
            </GlassButtonGroupItem>
            <GlassButtonGroupItem
              title="清空"
              aria-label="清空"
              disabled={!text}
              onClick={() => commitText('')}
            >
              <Icon name="trash" size={14} />
            </GlassButtonGroupItem>
          </GlassButtonGroup>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json,text/plain"
            hidden
            onChange={(event) => {
              void openFile(event.target.files?.[0])
              event.target.value = ''
            }}
          />
        </header>

        {transformOpen && parsed.state === 'ok' && (
          <div className="pd-transform-bar">
            <div className="pd-transform-head">
              <span className="pd-transform-label">筛选 / 转换（JS 表达式，变量为 data）</span>
              <GlassInput
                size="sm"
                value={transformExpr}
                onValueChange={setTransformExpr}
                placeholder="例如：data.endpoints.filter(x => x.enabled)"
                clearLabel="清空表达式"
                aria-label="JSON 转换表达式"
                spellCheck={false}
                className="pd-transform-input"
                inputClassName="font-mono text-[12.5px]"
              />
              <GlassButton
                size="sm"
                material="tinted"
                className="pd-accent-glass-btn"
                disabled={!transformPreview?.ok}
                onClick={() => {
                  if (transformPreview?.ok) {
                    commitText(transformPreview.text)
                    setTransformOpen(false)
                    toast('已应用转换结果')
                  }
                }}
              >
                应用
              </GlassButton>
              <GlassButton
                size="sm"
                material="tinted"
                className="pd-neutral-glass-btn"
                aria-label="关闭转换栏"
                onClick={() => setTransformOpen(false)}
              >
                关闭
              </GlassButton>
            </div>
            {transformPreview && !transformPreview.ok && (
              <div className="pd-transform-error">{transformPreview.error}</div>
            )}
          </div>
        )}

        <div className={`pd-editor-panes is-${view}`}>
          {showCode && (
            <section className="pd-pane" aria-label="JSON 文本编辑">
              <JsonCodeEditor
                value={text}
                onChange={handleCodeChange}
                ariaLabel="JSON 文本"
                error={parsed.state === 'error' ? parsed : null}
              />
            </section>
          )}

          {showTree && (
            <section className="pd-pane" aria-label="JSON 树形编辑">
              {parsed.state === 'ok' ? (
                <JsonTreeEditor value={parsed.value} onChange={handleTreeChange} />
              ) : parsed.state === 'empty' ? (
                <div className="pd-empty-state">
                  <p className="pd-empty-title">空文档</p>
                  <p className="pd-empty-desc">粘贴 JSON 内容，或从下面快速开始</p>
                  <div className="pd-empty-actions">
                    <GlassButton size="sm" material="clear" onClick={() => commitText('{\n  \n}')}>
                      新建对象 {'{}'}
                    </GlassButton>
                    <GlassButton size="sm" material="clear" onClick={() => commitText('[\n  \n]')}>
                      新建数组 {'[]'}
                    </GlassButton>
                    <GlassButton
                      size="sm"
                      material="tinted"
                      className="pd-accent-glass-btn"
                      onClick={loadSample}
                    >
                      载入示例
                    </GlassButton>
                  </div>
                </div>
              ) : (
                <div className="pd-empty-state">
                  <p className="pd-empty-title is-error">JSON 语法有误</p>
                  <p className="pd-empty-desc pd-mono">{parsed.message}</p>
                  {view === 'tree' && (
                    <GlassButton size="sm" material="clear" onClick={() => setView('code')}>
                      切到文本修复
                    </GlassButton>
                  )}
                </div>
              )}
            </section>
          )}
        </div>

        <footer className="pd-statusbar" aria-live="polite">
          <span className={`pd-status-dot is-${parsed.state}`} aria-hidden="true" />
          <span className="pd-status-text">
            {parsed.state === 'ok'
              ? `合法 JSON · ${byteSize} · ${nodeCount} 个节点`
              : parsed.state === 'error'
                ? `语法错误${parsed.line ? `（第 ${parsed.line} 行）` : ''}`
                : '空文档'}
          </span>
        </footer>
      </div>
    </div>
  )
}
