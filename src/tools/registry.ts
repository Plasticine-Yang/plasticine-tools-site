import type { ComponentType } from 'react'
import type { IconName } from '../components/Icon'
import DomainReplacer from './domain-replacer/DomainReplacer'
import JsonDiffTool from './json-diff/JsonDiffTool'
import JsonEditorTool from './json-editor/JsonEditorTool'

export type ToolProps = {
  /** Position in the registry. */
  index: number
}

export type Tool = {
  id: string
  name: string
  icon: IconName
  description: string
  /** `workspace` fills the viewport below the top bar; `page` scrolls like a document. */
  layout: 'workspace' | 'page'
  component: ComponentType<ToolProps>
}

/**
 * Register new tools here. The top bar switch and routing are generated from
 * this list, in array order.
 */
export const tools: Tool[] = [
  {
    id: 'json-editor',
    name: 'JSON 编辑',
    icon: 'braces',
    description: '双栏编辑、转换与差异对比',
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
    description: '批量替换链接来源，保留路径与参数',
    layout: 'page',
    component: DomainReplacer,
  },
]
