import { useEffect, useMemo, useState } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { Checkbox } from '@/components/liquid-glass/controls/Checkbox'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import { toast } from '@/components/liquid-glass/glass-toast'
import Icon from '../../components/Icon'
import { useCopy } from '../../lib/useCopy'
import { useLocalStorage } from '../../lib/useLocalStorage'
import type { ToolProps } from '../registry'
import { normalizeDomain, replaceOriginForProfiles } from './transform'
import type { DomainProfile } from './transform'

const PROFILES_KEY = 'plasticine-tools:domain-replacer:profiles'
const LEGACY_DOMAIN_KEY = 'plasticine-tools:domain-replacer:base-domain'

const EXAMPLE_INPUT =
  'http://192.168.1.100:8800/s/example-path?viewToken=EXAMPLE_TOKEN_1234567890\nhttps://10.0.0.12:3000/dashboard/overview#metrics'

function createId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function readInitialProfiles(): DomainProfile[] {
  try {
    const raw = window.localStorage.getItem(PROFILES_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed as DomainProfile[]
    }
    const legacy = window.localStorage.getItem(LEGACY_DOMAIN_KEY)
    if (legacy) {
      const legacyVal = JSON.parse(legacy)
      if (typeof legacyVal === 'string' && normalizeDomain(legacyVal)) {
        return [
          {
            id: createId(),
            alias: '默认域名',
            domain: normalizeDomain(legacyVal),
            enabled: true,
          },
        ]
      }
    }
  } catch {
    // ignore storage errors
  }
  return []
}

export default function DomainReplacer(_props: ToolProps) {
  const [profiles, setProfiles] = useState<DomainProfile[]>(readInitialProfiles)
  const [keepScheme, setKeepScheme] = useLocalStorage('domain-replacer:keep-scheme', true)
  const [input, setInput] = useState('')
  const [aliasDraft, setAliasDraft] = useState('')
  const [domainDraft, setDomainDraft] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editAlias, setEditAlias] = useState('')
  const [editDomain, setEditDomain] = useState('')
  const { copy, copiedId } = useCopy()

  useEffect(() => {
    try {
      window.localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles))
    } catch {
      // ignore storage errors
    }
  }, [profiles])

  const { groups, errors, sourceCount } = useMemo(
    () =>
      input.trim()
        ? replaceOriginForProfiles(input, profiles, keepScheme)
        : { groups: [], errors: [], sourceCount: 0 },
    [input, profiles, keepScheme],
  )

  const enabledCount = useMemo(
    () => profiles.filter((p) => p.enabled && normalizeDomain(p.domain)).length,
    [profiles],
  )

  const allOutputs = useMemo(
    () => groups.flatMap((g) => g.items.map((item) => item.output)),
    [groups],
  )

  const addProfile = () => {
    const normalized = normalizeDomain(domainDraft)
    if (!normalized) {
      toast('请输入有效的目标域名')
      return
    }
    const next: DomainProfile = {
      id: createId(),
      alias: aliasDraft.trim(),
      domain: normalized,
      enabled: true,
    }
    setProfiles((prev) => [...prev, next])
    setAliasDraft('')
    setDomainDraft('')
    toast(`已添加${next.alias ? `「${next.alias}」` : normalized}`)
  }

  const toggleProfile = (id: string) => {
    setProfiles((prev) => prev.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p)))
  }

  const selectOnly = (id: string) => {
    setProfiles((prev) => prev.map((p) => ({ ...p, enabled: p.id === id })))
  }

  const toggleAll = () => {
    const allEnabled = profiles.length > 0 && profiles.every((p) => p.enabled)
    setProfiles((prev) => prev.map((p) => ({ ...p, enabled: !allEnabled })))
  }

  const removeProfile = (id: string) => {
    setProfiles((prev) => prev.filter((p) => p.id !== id))
    if (editingId === id) setEditingId(null)
  }

  const startEdit = (profile: DomainProfile) => {
    setEditingId(profile.id)
    setEditAlias(profile.alias)
    setEditDomain(profile.domain)
  }

  const commitEdit = () => {
    if (!editingId) return
    const normalized = normalizeDomain(editDomain)
    if (!normalized) {
      toast('域名不能为空')
      return
    }
    setProfiles((prev) =>
      prev.map((p) =>
        p.id === editingId ? { ...p, alias: editAlias.trim(), domain: normalized } : p,
      ),
    )
    setEditingId(null)
  }

  const fillPresetExamples = () => {
    setProfiles([
      { id: createId(), alias: '测试环境', domain: 'test.example.com', enabled: true },
      { id: createId(), alias: '预发环境', domain: 'staging.example.com', enabled: true },
      { id: createId(), alias: '线上生产', domain: 'app.example.com', enabled: false },
    ])
    if (!input.trim()) setInput(EXAMPLE_INPUT)
  }

  const copyAll = () => {
    if (allOutputs.length === 0) return
    void copy(allOutputs.join('\n'), 'all')
    toast(`已复制全部 ${allOutputs.length} 条链接`)
  }

  const copyGroup = (id: string, label: string, urls: string[]) => {
    if (urls.length === 0) return
    void copy(urls.join('\n'), `group:${id}`)
    toast(`已复制「${label}」的 ${urls.length} 条链接`)
  }

  const copyLine = (output: string, copyId: string) => {
    void copy(output, copyId)
    toast('已复制链接')
  }

  return (
    <div className="dr-layout">
      <div className="dr-main">
        <section className="pd-glass-surface dr-section" aria-label="原始链接">
          <header className="dr-section-head">
            <div className="dr-section-title-row">
              <h1 className="dr-title">域名替换</h1>
              <span className="dr-meta pd-tabular">
                {sourceCount ? `${sourceCount} 条链接` : '每行一条链接，保留路径与参数'}
              </span>
            </div>
            <div className="dr-head-actions">
              <GlassButton size="sm" material="clear" onClick={() => setInput(EXAMPLE_INPUT)}>
                填入示例
              </GlassButton>
              <GlassButton size="sm" material="clear" onClick={() => setInput('')} disabled={!input}>
                清空
              </GlassButton>
            </div>
          </header>

          <textarea
            className="dr-textarea"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={'每行粘贴一个链接，例如：\nhttp://192.168.1.100:8800/path?token=abc'}
            spellCheck={false}
            aria-label="原始链接，每行一个"
          />
        </section>

        <section className="pd-glass-surface dr-section" aria-label="替换结果">
          <header className="dr-section-head">
            <div className="dr-section-title-row">
              <h2 className="dr-subtitle">替换结果</h2>
              <span className="dr-meta pd-tabular">
                {allOutputs.length > 0
                  ? `${groups.length} 个域名 · 共 ${allOutputs.length} 条`
                  : errors.length > 0
                    ? `${errors.length} 条无法解析`
                    : '实时输出'}
              </span>
            </div>
            <GlassButton
              size="sm"
              material="tinted"
              className="pd-accent-glass-btn"
              aria-label="复制全部替换结果"
              disabled={allOutputs.length === 0}
              icon={<Icon name={copiedId === 'all' ? 'check' : 'copy'} size={14} />}
              iconPosition="start"
              onClick={copyAll}
            >
              {copiedId === 'all' ? '已复制' : '复制全部'}
            </GlassButton>
          </header>

          <div className="dr-results" aria-live="polite">
            {!input.trim() ? (
              <p className="dr-empty-hint">在上方粘贴链接后，将按已勾选的目标域名即时生成结果。</p>
            ) : enabledCount === 0 ? (
              <p className="dr-empty-hint">请先添加并勾选至少一个目标域名。</p>
            ) : (
              <>
                {errors.length > 0 && (
                  <div className="dr-error-list" role="alert">
                    {errors.map((err) => (
                      <div key={err.lineIndex} className="dr-error-row">
                        <span className="dr-error-src">{err.input}</span>
                        <span className="dr-error-msg">{err.error}</span>
                      </div>
                    ))}
                  </div>
                )}

                {groups.map((group) => {
                  const displayName = group.profile.alias || group.normalizedDomain
                  const groupUrls = group.items.map((i) => i.output)
                  const groupCopyId = `group:${group.profile.id}`
                  return (
                    <div key={group.profile.id} className="dr-group">
                      <div className="dr-group-head">
                        <span className="dr-group-alias">{displayName}</span>
                        {group.profile.alias && (
                          <span className="dr-group-domain">{group.normalizedDomain}</span>
                        )}
                        <span className="pd-spacer" />
                        {groupUrls.length > 1 && (
                          <button
                            type="button"
                            className="pd-btn-ghost"
                            onClick={() => copyGroup(group.profile.id, displayName, groupUrls)}
                          >
                            <Icon name={copiedId === groupCopyId ? 'check' : 'copy'} size={13} />
                            <span>{copiedId === groupCopyId ? '已复制' : '复制该组'}</span>
                          </button>
                        )}
                      </div>

                      <div className="dr-group-rows">
                        {group.items.map((item) => {
                          const rowCopyId = `${group.profile.id}:${item.lineIndex}`
                          return (
                            <div key={rowCopyId} className="dr-result-row">
                              <code className="dr-result-url">{item.output}</code>
                              <button
                                type="button"
                                className="pd-btn-ghost dr-copy-btn"
                                aria-label={`复制 ${displayName} 第 ${item.lineIndex + 1} 条`}
                                onClick={() => copyLine(item.output, rowCopyId)}
                              >
                                <Icon name={copiedId === rowCopyId ? 'check' : 'copy'} size={13} />
                                <span>{copiedId === rowCopyId ? '已复制' : '复制'}</span>
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </>
            )}
          </div>
        </section>
      </div>

      <aside className="dr-aside" aria-label="目标域名管理">
        <section className="pd-glass-surface dr-panel">
          <header className="dr-panel-head">
            <h2 className="dr-subtitle">目标域名</h2>
            <span className="dr-meta pd-tabular">
              {profiles.length > 0 ? `已选 ${enabledCount} / ${profiles.length}` : '支持多域名与别名'}
            </span>
            <span className="pd-spacer" />
            {profiles.length > 1 && (
              <button type="button" className="pd-link-btn" onClick={toggleAll}>
                {profiles.every((p) => p.enabled) ? '取消全选' : '全选'}
              </button>
            )}
          </header>

          <form
            className="dr-add-form"
            onSubmit={(event) => {
              event.preventDefault()
              addProfile()
            }}
          >
            <GlassInput
              size="sm"
              value={aliasDraft}
              onValueChange={setAliasDraft}
              placeholder="别名（可选，如 测试）"
              clearLabel="清空别名"
              aria-label="域名别名"
              spellCheck={false}
              className="w-full"
            />
            <div className="dr-add-row">
              <GlassInput
                size="sm"
                value={domainDraft}
                onValueChange={setDomainDraft}
                placeholder="域名，如 test.example.com"
                clearLabel="清空域名"
                aria-label="目标域名"
                spellCheck={false}
                className="min-w-0 flex-1"
                inputClassName="font-mono text-[12.5px]"
              />
              <GlassButton
                type="submit"
                size="sm"
                material="tinted"
                className="pd-accent-glass-btn shrink-0"
                icon={<Icon name="plus" size={14} />}
                iconPosition="start"
              >
                添加
              </GlassButton>
            </div>
          </form>

          {profiles.length === 0 ? (
            <div className="dr-domains-empty">
              <p>还没有配置目标域名，可添加多个环境域名并分别设置别名。</p>
              <button type="button" className="pd-link-btn" onClick={fillPresetExamples}>
                载入示例域名
              </button>
            </div>
          ) : (
            <ul className="dr-domain-list">
              {profiles.map((profile) => {
                const isEditing = editingId === profile.id
                if (isEditing) {
                  return (
                    <li key={profile.id} className="dr-domain-item is-editing">
                      <GlassInput
                        size="sm"
                        value={editAlias}
                        onValueChange={setEditAlias}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') commitEdit()
                          if (event.key === 'Escape') setEditingId(null)
                        }}
                        placeholder="别名（可选）"
                        clearLabel="清空别名"
                        aria-label="编辑别名"
                        className="w-full"
                        autoFocus
                      />
                      <GlassInput
                        size="sm"
                        value={editDomain}
                        onValueChange={setEditDomain}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') commitEdit()
                          if (event.key === 'Escape') setEditingId(null)
                        }}
                        placeholder="目标域名"
                        clearLabel="清空域名"
                        aria-label="编辑域名"
                        className="w-full"
                        inputClassName="font-mono text-[12.5px]"
                      />
                      <div className="dr-edit-actions">
                        <GlassButton
                          size="sm"
                          material="tinted"
                          className="pd-accent-glass-btn"
                          onClick={commitEdit}
                        >
                          保存
                        </GlassButton>
                        <GlassButton
                          size="sm"
                          material="tinted"
                          className="pd-neutral-glass-btn"
                          onClick={() => setEditingId(null)}
                        >
                          取消
                        </GlassButton>
                      </div>
                    </li>
                  )
                }

                return (
                  <li
                    key={profile.id}
                    className={`dr-domain-item${profile.enabled ? ' is-enabled' : ''}`}
                  >
                    <div className="dr-domain-check">
                      <Checkbox
                        size="sm"
                        label=""
                        checked={profile.enabled}
                        onChange={() => toggleProfile(profile.id)}
                      />
                      <button
                        type="button"
                        className="dr-domain-info"
                        onClick={() => toggleProfile(profile.id)}
                      >
                        <span className="dr-domain-alias">{profile.alias || profile.domain}</span>
                        {profile.alias && <span className="dr-domain-host">{profile.domain}</span>}
                      </button>
                    </div>

                    <div className="dr-domain-actions">
                      {profiles.length > 1 && (
                        <button
                          type="button"
                          className="pd-btn-ghost dr-only-btn"
                          onClick={() => selectOnly(profile.id)}
                          title="只使用此域名"
                        >
                          仅选
                        </button>
                      )}
                      <button
                        type="button"
                        className="pd-icon-btn pd-icon-btn-sm"
                        onClick={() => startEdit(profile)}
                        title="编辑别名或域名"
                        aria-label={`编辑 ${profile.alias || profile.domain}`}
                      >
                        <Icon name="edit" size={14} />
                      </button>
                      <button
                        type="button"
                        className="pd-icon-btn pd-icon-btn-sm is-danger"
                        onClick={() => removeProfile(profile.id)}
                        title="删除域名"
                        aria-label={`删除 ${profile.alias || profile.domain}`}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

          <div className="dr-panel-foot">
            <Switch
              size="sm"
              label="保留原链接协议"
              description="关闭后统一使用 http"
              labelSide="left"
              checked={keepScheme}
              onChange={setKeepScheme}
            />
          </div>
        </section>
      </aside>
    </div>
  )
}
