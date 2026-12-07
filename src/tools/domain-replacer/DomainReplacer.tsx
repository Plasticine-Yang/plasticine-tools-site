import { useMemo, useState } from 'react'
import Icon from '../../components/Icon'
import { GlassButton, GlassCard } from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import { toast } from '@/components/liquid-glass/glass-toast'
import { useLocalStorage } from '../../lib/useLocalStorage'
import { useCopy } from '../../lib/useCopy'
import type { ToolProps } from '../registry'
import { normalizeDomain, replaceOriginInLines } from './transform'
import type { LineResult } from './transform'

type OkLine = Extract<LineResult, { kind: 'ok' }>

const EXAMPLE_INPUT = 'http://192.168.1.100:8800/s/example-path?viewToken=EXAMPLE_TOKEN_1234567890'

export default function DomainReplacer(_props: ToolProps) {
  const [baseDomain, setBaseDomain] = useLocalStorage('domain-replacer:base-domain', '')
  const [keepScheme, setKeepScheme] = useLocalStorage('domain-replacer:keep-scheme', true)
  const [input, setInput] = useState('')
  const { copy, copiedId } = useCopy()

  const normalizedDomain = useMemo(() => normalizeDomain(baseDomain), [baseDomain])
  const results = useMemo(
    () => (input.trim() ? replaceOriginInLines(input, baseDomain, keepScheme) : []),
    [input, baseDomain, keepScheme],
  )

  const lineCount = useMemo(() => input.split('\n').filter((line) => line.trim()).length, [input])
  const okResults = results.filter((line): line is OkLine => line.kind === 'ok')
  const errorCount = results.filter((line) => line.kind === 'error').length
  const outputText = okResults.map((line) => line.output).join('\n')

  const copyAll = () => {
    void copy(outputText, 'all')
    toast(`已复制全部 ${okResults.length} 条链接`)
  }

  const copyLine = (output: string, copyId: string) => {
    void copy(output, copyId)
    toast('已复制替换后的链接')
  }

  return (
    <div className="mx-auto grid max-w-[1140px] grid-cols-1 items-start gap-5 pt-2 pb-12 lg:grid-cols-[minmax(0,1fr)_348px]">
      <div className="flex min-w-0 flex-col gap-5">
        <section className="liquid-surface overflow-hidden">
          <header className="flex items-start justify-between gap-4 px-6 pt-6 pb-4">
            <div>
              <h1 className="m-0 text-[19px] font-semibold tracking-[-0.02em] text-slate-900 dark:text-white">
                域名替换
              </h1>
              <p className="mt-1 mb-0 text-[13.5px] text-slate-500 dark:text-slate-400">
                把链接里的 IP 与端口换成基准域名，路径、参数和锚点原样保留
              </p>
            </div>
            <span className={`status-pill ${lineCount ? 'status-pill-ok' : ''}`}>
              {lineCount ? `${lineCount} 条链接` : '等待输入'}
            </span>
          </header>

          <div className="px-6 pb-5">
            <textarea
              id="sourceLinks"
              className="h-44 w-full resize-y rounded-2xl border border-slate-900/10 bg-white/65 px-4 py-3.5 font-mono text-[13px] leading-relaxed text-slate-900 shadow-[0_1px_0_rgba(255,255,255,0.8)_inset] outline-none transition-all placeholder:text-slate-400 focus:border-[#007aff]/60 focus:bg-white/85 focus:ring-4 focus:ring-[#007aff]/12 dark:border-white/12 dark:bg-slate-950/45 dark:text-slate-100 dark:shadow-none dark:placeholder:text-slate-500 dark:focus:border-[#0a84ff]/70 dark:focus:bg-slate-950/65 dark:focus:ring-[#0a84ff]/20"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={'每行一个链接，例如\nhttps://192.168.1.100:8800/path?view=detail'}
              spellCheck={false}
              aria-label="原始链接，每行一个"
            />
          </div>

          <footer className="flex items-center gap-2.5 border-t border-slate-900/8 px-6 py-3.5 dark:border-white/8">
            <GlassButton size="sm" material="clear" onClick={() => setInput(EXAMPLE_INPUT)}>
              填入示例
            </GlassButton>
            <GlassButton size="sm" material="clear" onClick={() => setInput('')} disabled={!input}>
              清空
            </GlassButton>
          </footer>
        </section>

        <section className="liquid-surface overflow-hidden">
          <header className="flex items-center justify-between gap-4 px-6 py-5">
            <div>
              <h2 className="m-0 text-[17px] font-semibold tracking-[-0.015em] text-slate-900 dark:text-white">
                替换结果
              </h2>
              <p className="mt-1 mb-0 text-[13.5px] text-slate-500 dark:text-slate-400">
                {results.length
                  ? `${okResults.length} 条成功${errorCount ? `，${errorCount} 条无法转换` : ''}`
                  : '粘贴链接后即时出现在这里'}
              </p>
            </div>
            <GlassButton
              size="sm"
              material="tinted"
              className="bg-[#007aff] text-white"
              disabled={okResults.length === 0}
              icon={<Icon name={copiedId === 'all' ? 'check' : 'copy'} size={14} />}
              iconPosition="start"
              onClick={copyAll}
            >
              {copiedId === 'all' ? '已复制' : '复制全部'}
            </GlassButton>
          </header>

          {results.length > 0 && (
            <div
              className="flex flex-col gap-2.5 border-t border-slate-900/8 px-6 py-5 dark:border-white/8"
              aria-live="polite"
            >
              {results.map((line, lineIndex) => {
                if (line.kind === 'empty') return null
                if (line.kind === 'error') {
                  return (
                    <div
                      key={lineIndex}
                      className="rounded-2xl border border-rose-500/20 bg-rose-500/8 px-4 py-3 dark:border-rose-400/25 dark:bg-rose-500/12"
                    >
                      <div className="truncate font-mono text-[12px] text-slate-500 dark:text-slate-400">
                        {line.input}
                      </div>
                      <div className="mt-1 text-[13px] font-medium text-rose-600 dark:text-rose-400">
                        {line.error}
                      </div>
                    </div>
                  )
                }
                const copyId = `line-${lineIndex}`
                return (
                  <div key={lineIndex} className="liquid-subsurface px-4 py-3">
                    <div className="truncate font-mono text-[12px] text-slate-500 dark:text-slate-400">
                      {line.input}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-3">
                      <code className="min-w-0 flex-1 break-all font-mono text-[13px] font-medium text-slate-900 dark:text-slate-100">
                        {line.output}
                      </code>
                      <GlassButton
                        size="sm"
                        material="clear"
                        aria-label={`复制第 ${lineIndex + 1} 条结果`}
                        icon={<Icon name={copiedId === copyId ? 'check' : 'copy'} size={13} />}
                        iconPosition="start"
                        onClick={() => copyLine(line.output, copyId)}
                      >
                        {copiedId === copyId ? '已复制' : '复制'}
                      </GlassButton>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>

      <aside className="flex flex-col gap-5">
        <GlassCard className="p-6">
          <div className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-lg bg-[#007aff]/12 text-[#007aff] dark:bg-[#0a84ff]/20 dark:text-[#60a5fa]">
              <Icon name="globe" size={15} />
            </span>
            <h2 className="m-0 text-[16px] font-semibold tracking-[-0.015em] text-slate-900 dark:text-white">
              基准域名
            </h2>
          </div>

          <div className="mt-4">
            <GlassInput
              id="baseDomain"
              size="md"
              value={baseDomain}
              onValueChange={setBaseDomain}
              placeholder="foo.example.com"
              clearLabel="清空基准域名"
              spellCheck={false}
              autoComplete="off"
              aria-label="基准域名"
              aria-invalid={Boolean(baseDomain.trim()) && !normalizedDomain}
              start={<Icon name="link" size={15} />}
              className="w-full"
            />
            <p className="mt-3 mb-0 text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400" aria-live="polite">
              {normalizedDomain && normalizedDomain !== baseDomain.trim()
                ? `将使用 ${normalizedDomain}`
                : '协议和结尾斜杠会自动去掉，刷新后仍保留'}
            </p>
          </div>
        </GlassCard>

        <GlassCard className="p-6">
          <h2 className="m-0 text-[16px] font-semibold tracking-[-0.015em] text-slate-900 dark:text-white">
            选项设置
          </h2>
          <div className="mt-4 flex items-center justify-between">
            <Switch
              label="保留原链接协议"
              description="关闭后统一使用 http"
              labelSide="left"
              color="#007aff"
              checked={keepScheme}
              onChange={setKeepScheme}
            />
          </div>
        </GlassCard>
      </aside>
    </div>
  )
}
