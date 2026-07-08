# 衣橱 App 变更日志

## 2026-07-08

### 修复：收紧排序态、编辑态返回与空分类展示规则
- **任务**：补齐衣橱 P1 交互收口，并同步清理文档中的旧规则
- **修改文件**：
  - `js/pages/wardrobe-main.js`
  - `js/pages/detail.js`
  - `css/app.css`
  - `docs/技术方案.md`
  - `docs/完整版功能清单与实现分析.md`
- **决策原因**：
  - 排序模式改为更明确的完成态文案，同时保留“再次点击同一入口结束排序”的交互
  - 编辑页不再依赖历史栈回退到旧页面，改为显式切回浏览态，避免重命名、批量删除后出现过期内容
  - 空分类在首页继续保留卡片，只显示空状态提示，符合最新产品规则
  - 文档同步移除 PhotoSwipe 依赖描述，统一改为 Framework7 内置图片浏览能力

### 优化：为详情与编辑页缩略图网格补回左右安全边距
- **问题**：4 列缩略图虽然密度更合适，但左右两端贴屏过近，缺少基础内边距
- **修改文件**：
  - `css/app.css`
- **决策原因**：
  - 为网格增加左右 padding，在保留 4 列布局的前提下让单张图片略小一点，视觉上更稳也更符合移动端安全边距习惯

### 优化：收紧预览网格与页头间距
- **问题**：详情/编辑页预览图过大、单屏信息密度偏低，标题到分类名、分类名到图片区的留白也偏大
- **修改文件**：
  - `css/app.css`
- **决策原因**：
  - 将详情与编辑页网格统一调整为 4 列，更符合衣物缩略图浏览场景
  - 同步收紧页头、分类卡片头部和操作区间距，减少空洞感，让信息层级更紧凑

### 修复：页面滚动时标题遮挡与底部内容被 Tabbar 压住
- **问题**：内容上滑时会穿到透明标题区下方，下滑到底部时又有一部分被全局 Tabbar 遮挡
- **修改文件**：
  - `css/app.css`
  - `js/pages/wardrobe-main.js`
  - `js/pages/detail.js`
  - `js/pages/settings.js`
- **决策原因**：
  - 为各页面 Navbar 补充 `navbar-bg`，让标题区在滚动时保持稳定背景，不再出现内容穿透
  - 为 `page-content` 统一增加底部安全区和 Tabbar 预留空间，避免最后一屏内容被底部导航遮挡

### 优化：收敛页面 UI 到 Framework7 组件结构
- **任务**：整理当前页面中不合理、过于粗糙的 UI 表达，减少内联样式和临时拼接结构
- **修改文件**：
  - `css/app.css`
  - `js/pages/wardrobe-main.js`
  - `js/pages/detail.js`
  - `js/pages/settings.js`
- **决策原因**：
  - 将空状态、页头、操作区、统计区优先改回 Framework7 的 `block`、`card`、`list`、`button` 结构
  - 保留少量业务样式补充缩略图、排序按钮和页面层次，避免继续手写简单单一的原始样式
  - 让衣橱页、详情页、设置页在视觉上更统一，也为后续 P2 页面延续同一设计语言

### 重构：切换到 Framework7 标准 View + Router 架构
- **任务**：将原先绕过 Framework7 的页面管理方式，重构为标准的 View、Router、Tab 结构
- **修改文件**：
  - `index.html`
  - `app.js`
  - `css/app.css`
  - `sw.js`
- **决策原因**：
  - 原实现使用手动显隐和大量覆盖样式，导致 Tab、页面切换和 iOS 风格表现都不稳定
  - 改为 Framework7 标准架构后，导航、路由和底部 Tab 的职责更清晰，后续功能扩展成本更低

### P1 实现：衣橱主页、详情页三模式、设置页与底部导航
- **任务**：完成 P1 第一阶段的核心页面与数据流
- **修改文件**：
  - `app.js`
  - `js/db.js`
  - `js/utils.js`
  - `js/pages/wardrobe-main.js`
  - `js/pages/detail.js`
  - `js/pages/settings.js`
  - `css/app.css`
  - `manifest.json`
  - `lib/`
- **决策原因**：
  - 按需求文档落地衣橱主页、详情页新增/浏览/编辑三模式、设置页统计和导入导出
  - 保持 IndexedDB 即时保存策略，减少额外确认步骤
  - 搭配 Tab 在 P1 保留占位，待 P2 实现

### 修复：Framework7 资源加载、路由初始化与页面生命周期异常
- **问题**：页面曾出现空白、样式不生效、全局 `app` 访问异常、异步路由初始化失败、页面骨架出现但逻辑未执行等问题
- **修改文件**：
  - `index.html`
  - `app.js`
  - `sw.js`
  - `js/pages/wardrobe-main.js`
  - `js/pages/detail.js`
  - `js/pages/settings.js`
- **决策原因**：
  - 统一使用可稳定加载的 Framework7 bundle，并确保 iOS 主题样式能立即生效
  - 修正异步路由回调签名、`resolve({ content }, { on })` 用法和路由事件参数，避免页面只加载骨架不执行逻辑
  - 统一通过 `window.app` 访问 Framework7 实例，减少模块作用域带来的初始化错误

### 重构：移除不稳定的 JS Component 渲染链，改为 Router content 页面
- **问题**：JS Component + `$h` 渲染链多次触发 `component-loader` / `snabbdom` 类型错误，页面无法稳定渲染
- **修改文件**：
  - `app.js`
  - `js/pages/wardrobe-main.js`
  - `js/pages/detail.js`
  - `js/pages/settings.js`
- **决策原因**：
  - 现阶段优先恢复页面可用性，避免继续在 Framework7 组件模板细节上反复试错
  - 改为 `content + page lifecycle` 后，页面渲染与事件绑定路径更可控

### 修复：补齐 P1 页面交互与数据规则
- **问题**：在渲染链调整过程中，部分 P1 已确认内容被削弱或实现偏离文档
- **修改文件**：
  - `js/pages/wardrobe-main.js`
  - `js/pages/settings.js`
- **决策原因**：
  - 补回衣橱主页排序模式、展开/收起能力
  - 恢复设置页对 `outfits` 的导入处理，保证 `types + items + outfits` 的完整导入导出
  - 修正首页类型展示逻辑，预设 `上衣 / 裤子 / 鞋子` 即使件数为 0 也应显示
