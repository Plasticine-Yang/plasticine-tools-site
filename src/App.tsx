import { useEffect, useState } from 'react'
import Icon from './components/Icon'
import { Toaster } from './components/Toast'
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

  return (
    <div className={`pd-app pd-app-${active.layout}`}>
      <header className="pd-topbar">
        <a className="pd-brand" href="#/" aria-label="Plasticine Tools">
          <span className="pd-brand-mark" aria-hidden="true">
            P
          </span>
          <span className="pd-brand-name">Plasticine</span>
        </a>

        <nav className="pd-nav" aria-label="工具切换" role="tablist">
          {tools.map((tool) => {
            const isActive = tool.id === active.id
            return (
              <button
                key={tool.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`pd-nav-tab${isActive ? ' is-active' : ''}`}
                onClick={() => selectTool(tool.id)}
              >
                <Icon name={tool.icon} size={15} />
                <span>{tool.name}</span>
              </button>
            )
          })}
        </nav>

        <div className="pd-topbar-end">
          <button
            type="button"
            className="pd-icon-btn"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'}
            title={theme === 'dark' ? '浅色模式' : '深色模式'}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
          </button>
        </div>
      </header>

      <main className="pd-stage" key={active.id}>
        <ActiveComponent index={activeIndex} />
      </main>

      <Toaster />
    </div>
  )
}
