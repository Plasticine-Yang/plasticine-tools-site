---
schema: plasticine-design/v1
name: "Plasticine Tools"
mode: operate
dials:
  variance: 2
  motion: 2
  density: 8
colors:
  bg: "oklch(0.985 0.003 250)"
  surface: "oklch(0.962 0.005 250)"
  surface-raised: "oklch(1 0 0)"
  border: "oklch(0.895 0.006 250)"
  ink: "oklch(0.18 0.014 250)"
  ink-muted: "oklch(0.46 0.012 250)"
  accent: "oklch(0.52 0.16 255)"
  accent-ink: "oklch(0.99 0.002 255)"
  danger: "oklch(0.56 0.19 25)"
  warning: "oklch(0.62 0.14 70)"
  success: "oklch(0.54 0.14 152)"
dark:
  bg: "oklch(0.155 0.01 250)"
  surface: "oklch(0.195 0.012 250)"
  surface-raised: "oklch(0.235 0.013 250)"
  border: "oklch(0.31 0.012 250)"
  ink: "oklch(0.95 0.005 250)"
  ink-muted: "oklch(0.70 0.01 250)"
  accent: "oklch(0.68 0.15 255)"
  accent-ink: "oklch(0.14 0.012 255)"
  danger: "oklch(0.68 0.18 25)"
  warning: "oklch(0.76 0.13 75)"
  success: "oklch(0.68 0.14 152)"
typography:
  display: "'Inter', 'PingFang SC', 'Noto Sans SC', system-ui, sans-serif"
  body: "'Inter', 'PingFang SC', 'Noto Sans SC', system-ui, sans-serif"
  mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace"
  base-size: "14px"
  line-height: 1.5
radius:
  sm: "6px"
  md: "8px"
  lg: "12px"
motion:
  fast: "120ms"
  base: "160ms"
  ease: "cubic-bezier(0.2, 0.8, 0.2, 1)"
---

# Visual North Star

- **产品定位与受众**：面向开发者的纯本地轻量工具集（JSON 编辑、JSON 对比、多域名链接替换），在桌面高频常驻与移动临时查看下保持零干扰、即时响应。
- **单一视觉锚点**：工作区内容本身就是主视觉焦点——顶部只有一条极简 48px 导航栏，进入页面 1 秒内直接落到编辑器、差异表或链接输入框。
- **色彩与层次分工**：全站以低饱和中性色（`bg` / `surface` / `surface-raised`）配合 1px 细分割线建立清晰秩序；单一主强调色（`accent`）仅用于主动作按钮、当前激活项与焦点环；语义色（`success` / `warning` / `danger`）仅用于解析状态、JSON 差异标记与校验反馈。

## Component & Layout Rules

- 遵循 4px 基础栅格与紧凑工具密度（`density: 8`），用单层工作区面板与细分割线组织区域，不使用阴影堆叠与多层圆角嵌套。
- JSON 编辑器采用自研原生 React 文本 + 树形双视图（默认桌面分栏实时双向同步，支持切换纯文本/纯树形），交互直接点击编辑、悬停呈现轻操作，告别第三方编辑器割裂体验。
- 域名替换支持多域名配置与别名管理，允许按单个或多个启用域名批量生成结果，结果按域名别名清晰分组，一键复制单条、单组或全部。
- 全站统一单套线性 SVG 图标（`Icon.tsx`，1.6px 线宽），不以 Emoji 充当 UI 图标；所有数字统计启用 `font-variant-numeric: tabular-nums`。
- 交互控件覆盖 `default` / `hover` / `focus-visible` / `active` / `disabled` 五态，保证 WCAG AA 对比度与 44×44px 移动端触控热区。

## Anti-Slop Redlines

- 彻底移除 Liquid Glass 毛玻璃、流体背景光斑、渐变品牌徽章、装饰性「纯本地处理」药丸等一切冗余视觉噪音。
- 禁止卡片套卡片；禁止业务组件内裸写 hex 色值，全部通过 `DESIGN.md` 导出的 `--pd-*` 语义变量驱动。
- 工具界面零无故入场动画，仅保留 120–160ms 交互态微反馈，并严格遵循 `prefers-reduced-motion`。

## Page Overrides

- 全局三个工具共享同一 `operate` 模式与紧凑拨盘，无页面级覆写需求。
