import type { ComponentType } from 'react'
import type { IconName } from '../components/Icon'
import DomainReplacer from './domain-replacer/DomainReplacer'
import JsonDiffTool from './json-diff/JsonDiffTool'
import JsonEditorTool from './json-editor/JsonEditorTool'

export type ToolProps = {
  index: number
}

export type Tool = {
  id: string
  name: string
  icon: IconName
  description: string
  layout: 'workspace' | 'page'
  component: ComponentType<ToolProps>
}

export const tools: Tool[] = [
  {
    id: 'json-editor',
    name: 'JSON 编辑',
    icon: 'braces',
    description: '文本与树形双向实时编辑',
    layout: 'workspace',
    component: JsonEditorTool,
  },
  {
    id: 'json-diff',
    name: 'JSON 对比',
    icon: 'compare',
    description: '按结构比较，键顺序不算差异',
    layout: 'workspace',
    component: JsonDiffTool,
  },
  {
    id: 'domain-replacer',
    name: '域名替换',
    icon: 'globe',
    description: '多域名批量替换链接来源',
    layout: 'page',
    component: DomainReplacer,
  },
]
