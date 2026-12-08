import { useCallback, useMemo, useRef } from 'react'
import type { KeyboardEvent, UIEvent } from 'react'

type Props = {
  value: string
  onChange: (next: string) => void
  placeholder?: string
  ariaLabel: string
  error?: { message: string; line?: number; column?: number } | null
  compact?: boolean
}

export default function JsonCodeEditor({
  value,
  onChange,
  placeholder = '粘贴或输入 JSON…',
  ariaLabel,
  error,
  compact = false,
}: Props) {
  const gutterRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const lineCount = useMemo(() => {
    if (!value) return 1
    let count = 1
    for (let i = 0; i < value.length; i++) {
      if (value.charCodeAt(i) === 10) count++
    }
    return count
  }, [value])

  const handleScroll = useCallback((event: UIEvent<HTMLTextAreaElement>) => {
    if (gutterRef.current) {
      gutterRef.current.scrollTop = event.currentTarget.scrollTop
    }
  }, [])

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

  return (
    <div className={`pd-code-editor${compact ? ' is-compact' : ''}`}>
      <div className="pd-code-body">
        <div className="pd-code-gutter" ref={gutterRef} aria-hidden="true">
          {Array.from({ length: lineCount }, (_, idx) => {
            const lineNum = idx + 1
            const isErrorLine = error?.line === lineNum
            return (
              <span key={lineNum} className={isErrorLine ? 'is-error' : undefined}>
                {lineNum}
              </span>
            )
          })}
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
