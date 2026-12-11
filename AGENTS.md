# AGENTS.md — Reading Margin 快速上手（给 AI / 工程师）

> 一页上手。完整接手说明见 [`HANDOFF.md`](HANDOFF.md)；设计见 `docs/design.md`；验证见 `docs/verification.md`。
> 当前版本 **0.2.4**。被测/发布仓库：`https://github.com/hbg2312s/reading-margin`。

## 1. 这是什么

Obsidian 插件：**非破坏性**标色 + 旁注 + 侧栏 + 阅读统计（书库）。
原文 `.md` **一个字节都不改**，所有标注写在库内 sidecar JSON（`reading-margin/`）。

## 2. 铁律（改代码前必读）

- **原文绝不修改**：禁止 `vault.modify/process/append`、`editor.replace/setValue`（`tests/safety.test.mjs` 会失败）。
- **只有 `store.ts` 调 `adapter.write`**，且只写 `.json`；**只有 `export.ts` 可 `vault.create`**（用户点导出时）。
- **样式作用域**：侧栏/工具条/弹窗样式必须带 `.rm-sidebar` / `.rm-pill` / `.rm-popover`（否则被主题覆盖）。
- **锚点三级匹配**（精确→去空格→模糊）；找不到就标 orphan，**不猜位置**。
- **活动叶**：侧栏获焦时 `getActiveViewOfType(MarkdownView)` 返回 null；跳转走 `leafForFile` + `setActiveLeaf`。
- **代码块**：阅读视图不跳过 `pre`；`source-index.ts` 保留 fenced 内容（只去掉围栏行/信息串）。别再“优化”掉。
- **改色**：正文颜色由 `rm-c-*` class + 内联 `--rm-c/--rm-c-fill` 驱动；改色统一走 `main.updateHighlight` → `recolorMarks`。
- **弹窗头部 × = 删除该批注**（0.2.3 起，点一下即删、可用撤销恢复）；关闭靠点外部 / Esc，不再是 ×。

## 3. 目录与关键模块

```
src/
  main.ts            生命周期/命令/跳转/导出/撤销/阅读位置/重新定位
  sidebar-view.ts    侧栏六视图交互：本篇/全库/书库、筛选/搜索/标签/批量/分页
  popover.ts         旁注弹窗（桌面浮层/手机抽屉；× 删除；改色）
  selection.ts       选区捕获 + 浮动工具条 + 连续标注 + 重新定位钩子
  store.ts           sidecar 存储/撤销历史/阅读位置/迁移（唯一 adapter.write）
  anchor.ts / dom-text.ts / reading-render.ts / live-render.ts / paint.ts  锚点与渲染
  source-index.ts    原文剥离与 text↔raw 映射（含 fenced 代码）
  library.ts         书库统计（纯逻辑）
  search.ts          搜索解析/匹配/命中范围（正则/tag:/color:）
  merge.ts           三方合并地基（**未接线**）
  overlap.ts         覆盖合并纯逻辑
  tags.ts / paths.ts / sidecar-path.ts / types.ts / i18n.ts / settings-tab.ts / ui.ts
tests/               单测（95）+ 无头渲染 + 夹具
docs/                design.md / verification.md
main.js manifest.json styles.css   # 构建产物（发布用）
```

## 4. 构建与质量门

```bash
npm install
npm test          # 95 个单元测试
npm run build     # tsc --noEmit + esbuild production
npm run test:ui   # 无头 Chrome 渲染检查 + 截图（F:/AppCaches/Temp/opencode）
npm run test:obsidian  # 需另起带 --remote-debugging-port 的临时 Obsidian（真机集成）
```

## 5. 从改代码到验收

1. 改 `src/*`；需要时补 `tests/*.test.mjs`（并把新测试文件加入 `package.json` 的 `test` 与 `tests/build-tests.mjs` 的 modules）。
2. `npm test && npm run build`。
3. 把 `main.js`、`manifest.json`、`styles.css` 复制到测试库插件目录：
   `F:\workspace 2026\Obsidian\测试库\TestOB\.obsidian\plugins\reading-margin`
4. 在 Obsidian 里 `Ctrl+R` 重载（或用 devkit `reload`）；**只复制文件不等于已加载**。
5. **主库 `F:\Obsidian blender\OB 3D` 未安装，未经允许不要动；不要杀用户正在用的 Obsidian 进程。**

> 中文笔记名/路径较多时，注意 PowerShell 参数编码；必要时用 `_devkit` 或 obsdev 的 b64 参数传中文。

## 6. 调试工具链（两个都用）

**A. Node devkit（轻量、官方 CLI 封装）**：`F:\workspace 2026\Obsidian\插件\_devkit\obsdev.mjs`
```bash
npm run dev:reload   # 重载插件（目标库窗口需在前台）
npm run dev:errors
npm run dev:mobile   # 官方移动模拟 + 390×844 + 重载 + 截图 + 还原
```
支持任意插件/库：`node _devkit/obsdev.mjs eval|dom|errors|console|reload|mobile|phone|desktop|shot|mobile-shot`。

**B. Rust 工作台 obsdev（更强，可给 AI 用）**：`F:\workspace 2026\Obsidian\移动端模拟\dist\obsdev.exe`
```powershell
$O = "F:\workspace 2026\Obsidian\移动端模拟\dist\obsdev.exe"
& $O --port 9227 --launch --vault "F:\workspace 2026\Obsidian\测试库\TestOB" status
& $O --port 9227 reload reading-margin
& $O --port 9227 errors
& $O --port 9227 mobile-shot "$env:TEMP\rm-mobile.png" --device iphone-14-pro --open "宙斯" --id reading-margin --reset
```
GUI：`dist\obsdev-gui.exe`；MCP：`dist\obsdev-mcp.exe`（给 AI 客户端）。`--launch` 前需完全退出 Obsidian。

## 7. 数据与格式

- 单篇标注：`reading-margin/files/<笔记路径>.md.json`（`version/source/updatedAt/highlights[]`）。
- 阅读位置：`reading-margin/progress/<笔记路径>.md.json`（每篇一个；旧 `progress.json` 首次读写时自动拆分）。
- 回收：`reading-margin/trash/`；设置：`.obsidian/plugins/reading-margin/data.json`。
- `NoteHighlightFile` 可选 `tombstones`（三方合并地基；当前主链路未写入）。

## 8. 常改哪里

- 标注交互 / 侧栏：`sidebar-view.ts`、`selection.ts`、`popover.ts`。
- 渲染/锚点：`reading-render.ts`、`live-render.ts`、`anchor.ts`、`dom-text.ts`、`source-index.ts`。
- 存储/撤销：`store.ts`（`recordHistory` / `beginHistoryGroup` / `undo`）。
- 纯逻辑：`overlap.ts`、`merge.ts`、`library.ts`、`search.ts` —— 新增要在 `tests/build-tests.mjs` 加模块并补单测。
- 文案：`i18n.ts`（中英两份）；版本：`manifest.json`/`versions.json`/`package.json`。

## 9. 已知坑（高频）

- 代码块：`dom-text` 的 `SKIP_SELECTOR` 不要再加回 `pre`；`source-index` 不要跳过 fenced 内容。
- 改色：只写盘不重绘会“看起来没变”；必须 `recolorMarks`（class + 内联变量 + 延迟补绘）。
- 弹窗 × 现在是删除；若想要“× 关闭 + 垃圾桶删除”，需改 `popover.ts` 头部按钮。
- 侧栏跳转必须 `leafForFile` + `setActiveLeaf`（活动叶问题）。
- 阅读位置是滚动比例，不是字符锚点；图片加载后校正。
- 同篇多端同时改是“最后写入者胜”（非 md 同步语义）；三方合并未接线。

## 10. 发布与多端安装

- 发版：改版本 → `npm test && npm run build` → 装测试库验收 → `git commit/push` →
  `gh release create <ver> main.js manifest.json styles.css`（资产名必须这三件）。
- 仓库/BRAT：`hbg2312s/reading-margin`；BRAT 匿名 API 有 60 次/小时限流，建议在 BRAT 设置里配 GitHub PAT。
- **插件代码**：Obsidian Sync「已安装的社区插件」**或** BRAT 逐台安装，二选一（别同时用，会互相覆盖）。
- **标注数据**：Sync 勾「同步其他所有类型」，别排除 `reading-margin/`；每篇一个文件，跨笔记不互相覆盖。

## 11. 安全红线

- 不改原文、不写 `.md`；只在 `store.ts` 写 `.json`；只在 `export.ts` 新建文件。
- 只操作用户指定 vault；主库默认不碰。
- 不在用户真实文档里做输入测试；用一次性临时库/笔记。