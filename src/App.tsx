import { useEffect, useMemo, useState } from 'react'
import { GlassButton, GlassTabs } from '@/components/liquid-glass'
import { GlassToaster } from '@/components/liquid-glass/glass-toast'
import AmbientBackdrop from './components/AmbientBackdrop'
import Icon from './components/Icon'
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

      <div className={`pd-app pd-app-${active.layout}`}>
        <header className="pd-topbar">
          <a className="pd-brand" href="#/" aria-label="Plasticine Tools">
            <img
              src={`${import.meta.env.BASE_URL}favicon.svg`}
              alt=""
              aria-hidden="true"
              className="pd-brand-mark"
              width={28}
              height={28}
            />
            <span className="pd-brand-name">Plasticine</span>
          </a>

          <div className="pd-nav-wrap">
            <GlassTabs
              aria-label="工具切换"
              size="md"
              options={navOptions}
              value={active.id}
              onValueChange={selectTool}
              className="pd-glass-track"
              highlightClassName="bg-white/95 shadow-sm dark:bg-white/20"
            />
          </div>

          <div className="pd-topbar-end">
            <GlassButton
              size="sm"
              material="clear"
              tint={0.14}
              aria-label={theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'}
              title={theme === 'dark' ? '浅色模式' : '深色模式'}
              icon={<Icon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />}
              onClick={toggleTheme}
              className="w-9 px-0"
            />
          </div>
        </header>

        <main className="pd-stage" key={active.id}>
          <ActiveComponent index={activeIndex} />
        </main>
      </div>

      <GlassToaster side="top" align="end" title="通知" />
    </>
  )
}
