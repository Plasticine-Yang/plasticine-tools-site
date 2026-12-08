import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Icon from '../../components/Icon'
import { toast } from '../../components/Toast'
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
const MAX_HISTORY = 50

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
  const [text, setTextState] = useState<string>(readInitialText)
  const [history, setHistory] = useState<string[]>(() => [readInitialText()])
  const [cursor, setCursor] = useState(0)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { copy, copiedId } = useCopy()

  const commitText = useCallback(
    (next: string) => {
      setTextState(next)
      setHistory((prev) => {
        const sliced = prev.slice(0, cursor + 1)
        if (sliced[sliced.length - 1] === next) return prev
        const appended = [...sliced, next]
        return appended.length > MAX_HISTORY ? appended.slice(appended.length - MAX_HISTORY) : appended
      })
      setCursor((prev) => Math.min(prev + 1, MAX_HISTORY - 1))
    },
    [cursor],
  )

  const canUndo = cursor > 0
  const canRedo = cursor < history.length - 1

  const undo = useCallback(() => {
    if (!canUndo) return
    const nextCursor = cursor - 1
    setCursor(nextCursor)
    setTextState(history[nextCursor])
  }, [canUndo, cursor, history])

  const redo = useCallback(() => {
    if (!canRedo) return
    const nextCursor = cursor + 1
    setCursor(nextCursor)
    setTextState(history[nextCursor])
  }, [canRedo, cursor, history])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(TEXT_KEY, text)
      } catch {
        // ignore storage quota errors
      }
    }, 350)
    return () => window.clearTimeout(timer)
  }, [text])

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

  const parsed = useMemo(() => parseJson(text), [text])
  const nodeCount = useMemo(
    () => (parsed.state === 'ok' ? countNodes(parsed.value) : 0),
    [parsed],
  )

  const handleTreeChange = useCallback(
    (nextValue: JsonValue) => {
      commitText(JSON.stringify(nextValue, null, 2))
    },
    [commitText],
  )

  const formatDoc = () => {
    if (parsed.state !== 'ok') {
      toast('当前不是合法 JSON，无法格式化', 'error')
      return
    }
    commitText(JSON.stringify(parsed.value, null, 2))
    toast('已格式化')
  }

  const minifyDoc = () => {
    if (parsed.state !== 'ok') {
      toast('当前不是合法 JSON，无法压缩', 'error')
      return
    }
    commitText(JSON.stringify(parsed.value))
    toast('已压缩')
  }

  const sortDoc = () => {
    if (parsed.state !== 'ok') {
      toast('当前不是合法 JSON，无法排序', 'error')
      return
    }
    commitText(JSON.stringify(sortKeysDeep(parsed.value), null, 2))
    toast('已按字母顺序排列键名')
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
    <div className="pd-workspace">
      <header className="pd-toolbar">
        <div className="pd-segmented" role="group" aria-label="视图切换">
          {(
            [
              { id: 'split', label: '分栏', icon: 'split' },
              { id: 'code', label: '文本', icon: 'code' },
              { id: 'tree', label: '树形', icon: 'tree' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className={`pd-seg-btn${view === item.id ? ' is-active' : ''}`}
              aria-pressed={view === item.id}
              onClick={() => setView(item.id)}
            >
              <Icon name={item.icon} size={14} />
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <div className="pd-toolbar-group">
          <button type="button" className="pd-btn" onClick={formatDoc} disabled={parsed.state !== 'ok'}>
            <Icon name="format" size={14} />
            <span>格式化</span>
          </button>
          <button type="button" className="pd-btn" onClick={minifyDoc} disabled={parsed.state !== 'ok'}>
            <Icon name="minify" size={14} />
            <span>压缩</span>
          </button>
          <button type="button" className="pd-btn" onClick={sortDoc} disabled={parsed.state !== 'ok'}>
            <Icon name="sort" size={14} />
            <span className="pd-hide-sm">排序</span>
          </button>
        </div>

        <span className="pd-spacer" />

        <div className="pd-toolbar-group">
          <button
            type="button"
            className="pd-icon-btn"
            onClick={undo}
            disabled={!canUndo}
            title="撤销"
            aria-label="撤销"
          >
            <Icon name="undo" size={15} />
          </button>
          <button
            type="button"
            className="pd-icon-btn"
            onClick={redo}
            disabled={!canRedo}
            title="重做"
            aria-label="重做"
          >
            <Icon name="redo" size={15} />
          </button>
          <span className="pd-divider-v" aria-hidden="true" />
          <button
            type="button"
            className="pd-icon-btn"
            onClick={() => fileInputRef.current?.click()}
            title="导入 JSON 文件"
            aria-label="导入 JSON 文件"
          >
            <Icon name="open" size={15} />
          </button>
          <button
            type="button"
            className="pd-icon-btn"
            onClick={downloadDoc}
            disabled={!text}
            title="导出为 .json"
            aria-label="导出为 .json"
          >
            <Icon name="download" size={15} />
          </button>
          <button
            type="button"
            className="pd-icon-btn"
            onClick={copyDoc}
            disabled={!text}
            title="复制全文"
            aria-label="复制全文"
          >
            <Icon name={copiedId === 'doc' ? 'check' : 'copy'} size={15} />
          </button>
          <button
            type="button"
            className="pd-icon-btn"
            onClick={() => commitText('')}
            disabled={!text}
            title="清空"
            aria-label="清空"
          >
            <Icon name="trash" size={15} />
          </button>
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
        </div>
      </header>

      <div className={`pd-editor-panes is-${view}`}>
        {showCode && (
          <section className="pd-pane" aria-label="JSON 文本编辑">
            <JsonCodeEditor
              value={text}
              onChange={commitText}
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
                  <button type="button" className="pd-btn" onClick={() => commitText('{\n  \n}')}>
                    新建对象 {'{}'}
                  </button>
                  <button type="button" className="pd-btn" onClick={() => commitText('[\n  \n]')}>
                    新建数组 {'[]'}
                  </button>
                  <button type="button" className="pd-btn is-primary" onClick={loadSample}>
                    载入示例
                  </button>
                </div>
              </div>
            ) : (
              <div className="pd-empty-state">
                <p className="pd-empty-title is-error">JSON 语法有误</p>
                <p className="pd-empty-desc pd-mono">{parsed.message}</p>
                {view === 'tree' && (
                  <button type="button" className="pd-btn" onClick={() => setView('code')}>
                    切到文本修复
                  </button>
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
            ? `合法 JSON · ${formatBytes(text)} · ${nodeCount} 个节点`
            : parsed.state === 'error'
              ? `语法错误${parsed.line ? `（第 ${parsed.line} 行）` : ''}`
              : '空文档'}
        </span>
      </footer>
    </div>
  )
}
