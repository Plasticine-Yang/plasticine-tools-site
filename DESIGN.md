---
schema: plasticine-design/v1
name: "Plasticine Tools"
mode: operate
dials:
  variance: 3
  motion: 3
  density: 7
colors:
  bg: "oklch(0.965 0.009 248)"
  surface: "oklch(0.985 0.004 248)"
  surface-raised: "oklch(1 0 0)"
  border: "oklch(0.89 0.01 248)"
  ink: "oklch(0.18 0.015 248)"
  ink-muted: "oklch(0.45 0.014 248)"
  accent: "oklch(0.55 0.18 255)"
  accent-ink: "oklch(0.99 0.002 255)"
  danger: "oklch(0.53 0.19 25)"
  warning: "oklch(0.50 0.14 60)"
  success: "oklch(0.47 0.14 152)"
dark:
  bg: "oklch(0.14 0.014 252)"
  surface: "oklch(0.185 0.015 252)"
  surface-raised: "oklch(0.22 0.016 252)"
  border: "oklch(0.30 0.015 252)"
  ink: "oklch(0.95 0.006 248)"
  ink-muted: "oklch(0.71 0.012 248)"
  accent: "oklch(0.68 0.16 255)"
  accent-ink: "oklch(0.14 0.012 255)"
  danger: "oklch(0.68 0.18 25)"
  warning: "oklch(0.76 0.13 75)"
  success: "oklch(0.69 0.14 152)"
typography:
  display: "'Inter', 'PingFang SC', 'Noto Sans SC', system-ui, sans-serif"
  body: "'Inter', 'PingFang SC', 'Noto Sans SC', system-ui, sans-serif"
  mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace"
  base-size: "14px"
  line-height: 1.5
radius:
  sm: "8px"
  md: "12px"
  lg: "16px"
motion:
  fast: "120ms"
  base: "180ms"
  ease: "cubic-bezier(0.2, 0.8, 0.2, 1)"
---

# Visual North Star

- **产品定位与受众**：面向开发者的纯本地轻量工具集（JSON 编辑、JSON 对比、多域名链接替换），以 **Liquid Glass 光学交互控件 + 极简素面工作区** 呈现通透、克制、零干扰的日常体验。
- **单一视觉锚点**：工作区内容面板本身就是主视觉焦点；顶部只保留极简品牌标识、居中 Liquid Glass 导航切换与主题切换，去除多余副标题与状态徽章。
- **素面面板，玻璃控件（Liquid Glass 构图铁律）**：大块代码编辑、树形视图与结果列表保持干净、高可读的半透/素面容器，WebGL2 Liquid Glass 光学材质仅用于真实交互控件（`GlassTabs`、`GlassButton`、`GlassButtonGroup`、`GlassInput`、`GlassToaster`、`Switch`、`Checkbox`），绝不整屏堆砌嵌套卡片。

## Component & Layout Rules

- 遵循 `ecosystem-stack.md` 液态玻璃路由：原样复用 `src/components/liquid-glass/` WebGL2 光学引擎，不重写 shader，仅通过公开 props 与语义变量定制。
- JSON 编辑器提供「分栏 / 文本 / 树形」双向实时同步，并保留完整树形操作（随时可见的添加字段/项、前插/后插、类型切换、上移/下移、排序子节点、提取为根、包裹、筛选转换、复制路径与值、撤销/重做）。
- 域名替换支持多域名配置与别名管理，支持勾选多域名批量替换与「仅选」快速切换，结果按域名别名分组展示。
- 全站统一使用单套线性 SVG 图标（`Icon.tsx`），不以 Emoji 充当 UI 图标；所有数字统计启用 `tabular-nums`。

## Anti-Slop Redlines

- 禁止卡片套卡片、禁止冗余装饰药丸（如「纯本地处理」标签）、禁止业务源码裸写 hex 色值。
- 交互控件覆盖五态与可见 `:focus-visible` 焦点环，同时提供 `prefers-reduced-motion` 降级。
