import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, UIEvent } from 'react'

type Props = {
  value: string
  onChange: (next: string) => void
  placeholder?: string
  ariaLabel: string
  error?: { message: string; line?: number; column?: number } | null
  compact?: boolean
}

const OVERSCAN_LINES = 24
const BAND_LINES = 12

function JsonCodeEditor({
  value,
  onChange,
  placeholder = '粘贴或输入 JSON…',
  ariaLabel,
  error,
  compact = false,
}: Props) {
  const bodyRef = useRef<HTMLDivElement>(null)
  const gutterRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [viewportHeight, setViewportHeight] = useState(600)
  const [scrollBand, setScrollBand] = useState(0)

  const lineHeight = compact ? 20 : 22

  useEffect(() => {
    const el = bodyRef.current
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

  const lineCount = useMemo(() => {
    if (!value) return 1
    let count = 1
    for (let i = 0; i < value.length; i++) {
      if (value.charCodeAt(i) === 10) count++
    }
    return count
  }, [value])

  const handleScroll = useCallback(
    (event: UIEvent<HTMLTextAreaElement>) => {
      const top = event.currentTarget.scrollTop
      if (gutterRef.current) {
        gutterRef.current.scrollTop = top
      }
      const nextBand = Math.floor(top / (lineHeight * BAND_LINES))
      setScrollBand((prev) => (prev === nextBand ? prev : nextBand))
    },
    [lineHeight],
  )

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.key === 'Tab') {
        event.preventDefault()
        const el = event.currentTarget
        const start = el.selectionStart
        const end = el.selectionEnd
        const next = value.slice(0, start) + '  ' + value.slice(end)
        onChange(next)
        requestAnimationFrame(() => {
          el.selectionStart = el.selectionEnd = start + 2
        })
      }
    },
    [value, onChange],
  )

  const visibleLines = Math.ceil(viewportHeight / lineHeight) + BAND_LINES
  const startLine = Math.max(1, scrollBand * BAND_LINES + 1 - OVERSCAN_LINES)
  const endLine = Math.min(lineCount, scrollBand * BAND_LINES + visibleLines + OVERSCAN_LINES)
  const totalHeight = lineCount * lineHeight
  const offsetY = (startLine - 1) * lineHeight
  const gutterWidth = Math.max(44, String(lineCount).length * 8 + 20)

  const gutterNumbers = useMemo(() => {
    const items: number[] = []
    for (let n = startLine; n <= endLine; n++) items.push(n)
    return items
  }, [startLine, endLine])

  return (
    <div className={`pd-code-editor${compact ? ' is-compact' : ''}`}>
      <div className="pd-code-body" ref={bodyRef}>
        <div
          className="pd-code-gutter"
          ref={gutterRef}
          aria-hidden="true"
          style={{ minWidth: `${gutterWidth}px` }}
        >
          <div className="pd-code-gutter-spacer" style={{ height: `${totalHeight}px` }}>
            <div
              className="pd-code-gutter-window"
              style={{ transform: `translateY(${offsetY}px)` }}
            >
              {gutterNumbers.map((lineNum) => (
                <span key={lineNum} className={error?.line === lineNum ? 'is-error' : undefined}>
                  {lineNum}
                </span>
              ))}
            </div>
          </div>
        </div>
        <textarea
          ref={textareaRef}
          className="pd-code-textarea"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onScroll={handleScroll}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label={ariaLabel}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
        />
      </div>

      {error && (
        <div className="pd-code-error" role="alert">
          <span className="pd-code-error-loc">
            {error.line ? `第 ${error.line} 行${error.column ? ` 第 ${error.column} 列` : ''}` : '语法错误'}
          </span>
          <span className="pd-code-error-msg">{error.message}</span>
        </div>
      )}
    </div>
  )
}

export default memo(JsonCodeEditor)
