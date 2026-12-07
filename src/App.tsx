import { useEffect, useMemo, useState } from 'react'
import AmbientBackdrop from './components/AmbientBackdrop'
import Icon from './components/Icon'
import { GlassButton, GlassTabs } from '@/components/liquid-glass'
import { GlassToaster } from '@/components/liquid-glass/glass-toast'
import { fitJsonEditorMenus } from './lib/fitJsonEditorMenus'
import { trackJsonEditorMenuKeyboard } from './lib/trackJsonEditorMenuKeyboard'
import { useTheme } from './lib/useTheme'
import { tools } from './tools/registry'

function getToolIdFromHash(): string {
  const id = window.location.hash.replace(/^#\/?/, '')
  return tools.some((tool) => tool.id === id) ? id : tools[0].id
}

export default function App() {
  const [activeId, setActiveId] = useState(getToolIdFromHash)
  const { theme, toggleTheme } = useTheme()

  useEffect(() => {
    const onHashChange = () => setActiveId(getToolIdFromHash())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    const stopFitting = fitJsonEditorMenus()
    const stopTrackingKeys = trackJsonEditorMenuKeyboard()
    return () => {
      stopFitting()
      stopTrackingKeys()
    }
  }, [])

  const activeIndex = Math.max(
    0,
    tools.findIndex((tool) => tool.id === activeId),
  )
  const active = tools[activeIndex]
  const ActiveComponent = active.component

  useEffect(() => {
    document.title = `${active.name} · Plasticine Tools`
  }, [active.name])

  const selectTool = (id: string) => {
    window.location.hash = `/${id}`
    setActiveId(id)
  }

  const navOptions = useMemo(
    () =>
      tools.map((tool) => ({
        value: tool.id,
        label: tool.name,
        icon: <Icon name={tool.icon} size={15} />,
      })),
    [],
  )

  return (
    <>
      <AmbientBackdrop />

      <div className={`app app-${active.layout}`}>
        <header className="topbar">
          <a
            className="inline-flex items-center gap-2.5 justify-self-start text-slate-900 no-underline transition-opacity hover:opacity-80 dark:text-white"
            href="#/"
            aria-label="Plasticine Tools 首页"
          >
            <span
              aria-hidden="true"
              className="flex size-8 items-center justify-center rounded-[11px] bg-gradient-to-br from-[#0a84ff] via-[#3b82f6] to-[#6366f1] text-white shadow-[0_1px_0_rgba(255,255,255,0.45)_inset,0_8px_18px_-6px_rgba(10,132,255,0.65)]"
            >
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none">
                <path
                  d="M6.2 4.5h4.6a3.7 3.7 0 0 1 0 7.4H8.6v3.6H6.2V4.5Zm2.4 2.2v3h2.1a1.5 1.5 0 0 0 0-3H8.6Z"
                  fill="currentColor"
                />
                <circle cx="14.2" cy="14.2" r="1.8" fill="currentColor" opacity="0.85" />
              </svg>
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-[15px] font-semibold tracking-[-0.02em]">Plasticine Tools</span>
              <span className="mt-0.5 hidden text-[11px] font-medium text-slate-500 sm:inline dark:text-slate-400">
                Liquid Glass Studio
              </span>
            </span>
          </a>

          <GlassTabs
            aria-label="切换工具"
            size="lg"
            options={navOptions}
            value={active.id}
            onValueChange={selectTool}
            highlightClassName="bg-white/95 dark:bg-white/18"
          />

          <div className="hidden items-center gap-3 justify-self-end md:flex">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/60 bg-white/45 px-3 py-1 text-[12px] font-medium text-slate-600 shadow-[0_1px_0_rgba(255,255,255,0.75)_inset] backdrop-blur-md dark:border-white/12 dark:bg-white/8 dark:text-slate-300 dark:shadow-none">
              <Icon name="shield" size={13} className="text-emerald-600 dark:text-emerald-400" />
              纯本地浏览器处理
            </span>

            <GlassButton
              size="sm"
              material="clear"
              tint={0.18}
              aria-label={theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'}
              title={theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'}
              icon={<Icon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />}
              iconPosition="start"
              onClick={toggleTheme}
              className="px-3"
            >
              {theme === 'dark' ? '浅色' : '深色'}
            </GlassButton>
          </div>
        </header>

        <main className="stage" key={active.id}>
          <ActiveComponent index={activeIndex} />
        </main>
      </div>

      <GlassToaster side="top" align="end" title="通知" />
    </>
  )
}
