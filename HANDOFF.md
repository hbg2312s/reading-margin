# 接手文档 · Reading Margin（阅读边注）

> 最后更新：2026-12-11 · 版本 `0.2.4` · 维护者 PZQ
> 本文用于把项目完整交给下一个开发者/Agent。读它就够开始，不必翻历史记录。
> 一页快速上手见 [`AGENTS.md`](AGENTS.md)；设计见 `docs/design.md`，验证见 `docs/verification.md`。

---

## 0. 一句话

Obsidian 插件：**非破坏性**标色 + 旁注 + 侧栏。像微信读书一样划重点、写想法、看侧栏，
但 **Markdown 原文一个字节都不改**，所有标注写在库内独立的 sidecar JSON 里。

---

## 1. 快速上手（接手先做这 5 步）

1. 先读 [`AGENTS.md`](AGENTS.md)（一页上手）；需要细节再看本文件、`README.md`（用户向）、`docs/design.md`（设计）、`docs/verification.md`（验证说明）。
2. `cd "F:\workspace 2026\Obsidian\插件\reading-margin"`
3. 没有 `node_modules` 时先 `npm install`
4. `npm test`（95 个单元测试）+ `npm run build`
5. 把 `main.js`、`manifest.json`、`styles.css` 复制到测试库插件目录，让用户在 Obsidian 按 `Ctrl+R` 重载。
   测试库：`F:\workspace 2026\Obsidian\测试库\TestOB\.obsidian\plugins\reading-margin`

**主库 `F:\Obsidian blender\OB 3D` 未安装，未经用户明确同意不要动；不要杀用户正在用的 Obsidian 进程。**

---

## 2. 当前状态

| 项 | 值 |
| --- | --- |
| 代码目录 | `F:\workspace 2026\Obsidian\插件\reading-margin` |
| 测试库 | `F:\workspace 2026\Obsidian\测试库\TestOB`（`community-plugins.json` 已含 `reading-margin`） |
| 版本 / 最低 Obsidian | `0.2.4` / `1.5.0`，`isDesktopOnly: false`（支持手机） |
| 构建产物 | `main.js` SHA256 `4B2B85C6317557522A7214F5198B8BB1BEB5EE58ABB1B9052B28F08C7C5E461F`；`styles.css` `0D5E3A039952B814BEBC2360A6A6D0C99DEAFAD3D8BCBBD055288F4F568136F3` |
| 测试 | `npm test` = 95 个单元测试；`npm run test:ui` 无头 Chrome 渲染检查 |
| 数据目录 | 默认可见目录 `reading-margin/`（**不是**隐藏 `.reading-margin`，见第 6 节） |
| 测试库数据 | 已从 `.reading-margin` 迁移到 `reading-margin/`，旧目录剩余文件 0（只剩空目录壳） |

---

## 3. 功能总览

| 模块 | 能力 |
| --- | --- |
| 标色 | 阅读视图 + Live Preview；5 色（红/黄/绿/蓝/紫）、浓度、背景/下划线可调 |
| 重叠合并 | 微信读书式“覆盖”：新选区完全包含旧标注则吸收（旁注/标签/置顶并入）；部分重叠则裁掉重叠段、保留原色；内部插入则拆两段；同段改色不重复 |
| 选择工具条 | 桌面跟随选区、手机底部安全区；横向/竖向布局；连续标注模式（选中即用上次颜色，默认关） |
| 旁注 | Markdown 渲染、自动保存；弹窗改色/复制/删除；标签输入；侧栏内联编辑 |
| 侧栏 · 本篇 | 按章节分组、折叠、条数；搜索（正则 `/…/`、`tag:`、`color:`、普通词，命中词高亮）、颜色 / 有旁注 / 失效 筛选；排序（原文/最新/最早）；失效条目可「重新定位」 |
| 侧栏 · 全库 | 按“文章块”分组：每篇笔记一个醒目标题条（文件图标 + 14px 加粗正文色 + 计数徽标），条目用主题色左竖线括起 |
| 侧栏 · 书库 | 阅读统计：每篇笔记的标注数 / 旁注数 / 阅读进度条 / 最近阅读时间；排序（最近阅读 / 标注数 / 进度 / 名称）+ 只看有旁注；点击打开笔记；搜索按标题/引文/旁注/标签过滤 |
| 标注管理 | 标签（显示/点击筛选/`tag:` 搜索/导出）、置顶、批量多选（全选/改色/复制/导出/删除）、分页（每页 80） |
| 交互 | 点卡片任意处 = 跳原文；「展开全文/收起」；右键（桌面）/长按（手机）直接开操作菜单；通用撤销（新建/改色/合并/删除，批量合并为一步，最多 60 步）；专注模式；侧栏密度（舒适/紧凑）；字号（小/标准/大） |
| 阅读位置 | 按比例记忆，重新打开回到位置；图片加载后自动校正，用户滚动即停 |
| 导出 | 新建 Markdown 读书笔记（不覆盖已有），每条带 `obsidian://reading-margin?path=…&id=…` 回链；复制引用与旁注 |
| 其它 | 中英双语；手机端跳原文后收起抽屉；笔记重命名/删除迁移 sidecar |

---

## 4. 架构与关键约束（改代码前必读）

数据流：

```
Markdown 笔记（插件从不写）
        ├── 阅读视图  → DOM 文本索引 → 用 <mark> 包裹
        ├── Live Preview → CodeMirror 装饰
        └── sidecar JSON  reading-margin/files/<路径>.md.json
```

**硬约束（`tests/safety.test.mjs` 强制，破坏会让构建/测试失败）：**
- **原文绝不修改**：不调用 `vault.modify/process/append`、`editor.replace/setValue`，不往 `.md` 写标记。
- **只在 `store.ts` 写数据**：`adapter.write` 只允许出现在 `store.ts`，且只写 `.json`。
- **只允许 `export.ts` 新建文件**（`vault.create` 仅此一处，且只在用户点导出时）。
- **样式作用域**：侧栏/工具条/弹窗样式必须带 `.rm-sidebar` / `.rm-pill` / `.rm-popover`，
  否则会被 Obsidian 主题的 `button/input` 规则覆盖（踩过）。
- **锚点三级匹配**：精确 → 去空格 → 模糊（见 `anchor.ts`）。找不到不猜位置，标为“失效（orphan）”；侧栏失效条目可「重新定位」——进入后选中新位置即改写该条锚点。
- **活动叶问题**：点击侧栏后活动叶变成侧栏，`getActiveViewOfType(MarkdownView)` 会返回 null；
  `activeFilePath()` 用 `lastMarkdownPath` 兜底，`jumpToHighlight` 用 `leafForFile(path)` + `setActiveLeaf`。

---

## 5. 目录结构与模块职责

```
src/
  main.ts            插件生命周期、命令、跳转、导出、删除撤销、阅读位置、同步迁移
  sidebar-view.ts    侧栏 UI 与全部交互（分组/筛选/搜索/标签/置顶/批量/右键菜单/分页）
  popover.ts         旁注弹窗（桌面浮动 / 手机底部抽屉；标签输入）
  selection.ts       选区捕获 + 浮动工具条 + 连续标注
  store.ts           sidecar 存储、重命名/删除迁移、progress、旧目录迁移（唯一 adapter.write）
  anchor.ts          文本锚点生成与三级匹配；压缩索引缓存 + 模糊预算
  dom-text.ts        阅读视图 DOM 文本收集（跳过 UI/math；含 fenced 代码；可复用 norm 索引）
  reading-render.ts  阅读视图 DOM 标色（非重叠绘制）
  live-render.ts     CodeMirror 6 装饰
  paint.ts           区间拆分与“最近修改优先”绘制
  source-index.ts    去除 Markdown 标记、建立 text↔raw 偏移映射
  headings.ts        从源码提取标题路径
  export.ts          写导出文件（新建）
  export-markdown.ts 生成导出/剪贴板 Markdown（含 deep link）
  paths.ts / sidecar-path.ts  路径规范化与 sidecar 映射
  tags.ts            标签规范化/解析
  overlap.ts         新建标注与旧标注的“覆盖合并”纯逻辑
  merge.ts           三方合并纯逻辑（base/local/remote + tombstone；**尚未接线**）
  library.ts         书库/阅读统计聚合（每篇标注数/旁注数/进度/最近阅读；纯逻辑）
  search.ts          侧栏搜索解析/匹配/命中范围（正则、tag:、color:；纯逻辑）
  types.ts           类型真相源 + DEFAULT_SETTINGS
  i18n.ts            中英文案 + Translator
  settings-tab.ts    设置页
  ui.ts              el/图标按钮/flash/日期/复制/浮层定位/确认弹窗
```

其他：`README.md`（用户文档）、`docs/design.md`（设计说明）、`tests/`（单测与测试夹具）、
`main.js`/`manifest.json`/`styles.css`（构建产物，需复制到测试库）。

---

## 6. 数据格式与存储

单篇 sidecar：`reading-margin/files/<笔记路径>.md.json`

```json
{
  "version": 1,
  "source": "某篇文章.md",
  "updatedAt": 1730000000000,
  "highlights": [
    {
      "id": "uuid",
      "color": "red",
      "note": "这里的论证值得再读",
      "tags": ["论证", "待复习"],
      "pinned": false,
      "createdAt": 1730000000000,
      "updatedAt": 1730000000000,
      "anchor": {
        "quote": "岛屿本身就是大自然提前完成的密室。",
        "prefix": "……前面的原文",
        "suffix": "后面的原文……",
        "heading": ["一、岛屿是大自然提前做好的密室"],
        "offset": 1234,
        "fromRaw": 1234,
        "toRaw": 1248
      }
    }
  ]
}
```

- 其他：`reading-margin/trash/`（删除笔记时保留的 sidecar）、`reading-margin/progress/<笔记路径>.md.json`（**每篇一个**阅读位置文件：
  `{ "version": 1, "source": "<笔记路径>", "ratio": 0.42, "updatedAt": 1730000000000 }`）。
- **迁移**：插件加载时若发现旧 `.reading-margin/`，会递归 `rename` 到 `reading-margin/`；
  若设置仍是旧默认 `.reading-margin`，自动改为 `reading-margin`。
- **阅读位置迁移**：若存在旧的单文件 `reading-margin/progress.json`（`{ version:1, notes:{...} }`），
  首次读写阅读位置时自动拆成每篇一个 `progress/<笔记>.md.json`，成功后删除旧文件；已有对应分片则跳过。
- 重命名笔记会同步移动 `progress/` 分片；删除笔记会删除其阅读位置分片（不影响 `keepDeletedNotes` 对标注的保留策略）。
- sidecar 可带可选 `tombstones: { <id>: <删除时间戳> }`，供三方合并判断“删除”用；当前主链路尚未写入（见 `src/merge.ts`）。

---

## 7. 官方同步（重点）

**Obsidian 官方 Sync 不会同步任何以 `.` 开头的隐藏文件夹（只有 `.obsidian` 例外）**，
所以数据必须放在可见的 `reading-margin/`（默认已是）。

用户侧要求（每台设备都要做）：
1. 设置 → Sync → 选择性同步 → 打开 **「同步其他所有类型 / Sync all other types」**（`.json` 属其他类型）。
2. 不要把 `reading-margin/` 加入「排除的文件夹」。
3. 若要同步插件与设置，启用「已安装的社区插件」（会同步 `.obsidian/plugins/reading-margin/data.json`）。
4. 非 Markdown 文件是「最后修改者胜」：**同一篇笔记在两端同时改标注可能互相覆盖**；改不同笔记互不影响。
5. 阅读位置按笔记分文件（`reading-margin/progress/<笔记>.md.json`），**不同笔记互不覆盖**；
   同一篇笔记在两端同时滚动仍以最后写入为准（只是阅读位置，不影响标注）。

代码对应：`main.onload` 调用 `store.migrateFolder(".reading-margin", storageFolder)`；默认 `DEFAULT_SETTINGS.storageFolder = "reading-margin"`。

---

## 8. 构建与验证

```bash
npm install
npm test            # 95 单元测试（锚点/路径/存储/合并/标签/源码索引/三方合并/书库/搜索/安全）
npm run build       # tsc --noEmit + esbuild production
npm run test:ui     # 无头 Chrome 渲染检查 + 截图（F:/AppCaches/Temp/opencode）
npm run test:obsidian  # 需另起一个带 --remote-debugging-port 的临时 Obsidian（真机集成）
```

**本机手机/真机调试（跨插件通用工具 `F:\workspace 2026\Obsidian\插件\_devkit\obsdev.mjs`）**：

```bash
npm run dev:reload   # 重载插件（目标库窗口需在前台）
npm run dev:errors   # 读取运行时错误
npm run dev:mobile   # 官方移动模拟 + 390×844 + 重载 + 截图，最后还原桌面
```

详见 `_devkit/README.md`（支持任意插件 id / 任意库；也可 `node _devkit/obsdev.mjs eval|dom|shot|phone|desktop`）。

**Rust 工作台 obsdev（更强，可给 AI 用）**：`F:\workspace 2026\Obsidian\移动端模拟\dist\obsdev.exe`
（设计/接手见 `移动端模拟\HANDOFF.md`、`AGENTS.md`）

```powershell
$O = "F:\workspace 2026\Obsidian\移动端模拟\dist\obsdev.exe"
& $O --port 9227 --launch --vault "F:\workspace 2026\Obsidian\测试库\TestOB" status   # 需先完全退出 Obsidian
& $O --port 9227 reload reading-margin
& $O --port 9227 errors
& $O --port 9227 mobile-shot "$env:TEMP\rm-mobile.png" --device iphone-14-pro --open "宙斯" --id reading-margin --reset
```
GUI 双击 `移动端模拟\dist\obsdev-gui.exe`；MCP 用 `dist\obsdev-mcp.exe`。

发布前流程：`npm test && npm run build` → 复制 `main.js`、`manifest.json`、`styles.css`
到测试库插件目录 → 让用户 `Ctrl+R` 重载 → 验收。**只复制文件不等于已加载。**

真机验证用一次性临时仓库，不要直接跑在主库或用户正开着的仓库上。

## 8.1 发布与多端安装（GitHub / BRAT / Obsidian Sync）

- 仓库：`https://github.com/hbg2312s/reading-margin`（public）。
- Release 资产：`main.js`、`manifest.json`、`styles.css`；当前最新 **0.2.4**。
- 发版：改版本（`manifest.json`/`versions.json`/`package.json`）→ `npm test && npm run build` →
  装测试库验收 → `git add/commit && git push` → `gh release create <ver> main.js manifest.json styles.css`。
- **BRAT**：Add Beta plugin 填 `hbg2312s/reading-margin`。匿名 GitHub API 有 60 次/小时限流；
  出现 `rate limit exceeded` 时，在 BRAT 设置里配 GitHub PAT（public read-only 即可）。
- **多端安装二选一**：Obsidian Sync（勾「已安装的社区插件」）**或** BRAT 逐台安装；同时用会互相覆盖。
- **标注数据同步**：Sync 勾「同步其他所有类型」，不要排除可见目录 `reading-margin/`；
  每篇一个 `files/<note>.md.json`、`progress/<note>.md.json`，跨笔记不互相覆盖。
- **同篇多端并发**：非 md 文件“最后写入者胜”；三方合并（`merge.ts`）未接线，建议同篇同一时间只在一端改。
- 手机端确认版本：设置 → Reading Margin 顶部显示 `v0.2.4`（0.2.4 新增），以此判断是否真的加载到新版。

---

## 9. 已知限制 / 易踩的坑

- 只支持 Markdown 阅读视图 / Live Preview；PDF、EPUB 暂不支持。
- **代码块可标注**：阅读视图不再跳过 `pre`（`dom-text.ts`），`source-index.ts` 保留 fenced 代码内容（只去掉围栏行/信息串），因此阅读视图与 Live Preview 的文本一致、锚点可互通。行内代码同样支持。
- 代码块语言标记（fence 的信息串）与复制按钮不进入文本；`math` / `mermaid` 仍不参与标注。
- `progress/` 按笔记分文件；同一篇的两端同时滚动以最后写入为准（只是阅读位置）。
- 非 md 同步“最后修改者胜”，同篇两端同改会覆盖；暂无三方合并。
- 侧栏引用已改为“回原文取原始 Markdown 切片渲染”（保留加粗/列表/换行）：
  - 若选区从“2.”这类编号处开始，可能被 Markdown 渲染成有序列表（已知小瑕疵）；
  - 选区从加粗中间截断产生的孤立 `**`/`__`/`~~` 已由 `stripStrayMarkers` 清理。
- 引用截断用 `max-height`（不是 line-clamp），为了兼容 Markdown 块级子元素。
- 手机端长按 500ms 打开菜单为模拟实现，尚未覆盖所有真机差异。
- **改色即时重绘**：0.2.3 起 `recolorMarks`（class 切换），0.2.4 起再加内联 `--rm-c/--rm-c-fill` 变量与 120/450ms 补绘，避免重绘时序覆盖。仍需在手机端确认加载的是 **v0.2.4** 后复测；若仍不变，查 DOM/控制台定位。
- 手机端“更新没反应”多半不是插件问题：BRAT 匿名 GitHub API 限流（60/小时，配 PAT 解决），或 Obsidian Sync 把旧版插件覆盖回去。以设置页版本号为准。
- `getActiveViewOfType` 在侧栏获焦时返回 null——所有跳转都必须走 `leafForFile` + `setActiveLeaf`。
- 阅读位置是滚动比例，不是字符锚点；已加图片加载后校正。
- 旧数据迁移只在加载时执行一次；若两端都保留旧目录，可能各自迁移。

---

## 10. 待办优先级

**P0 · 稳定性 / 同步**
- 多设备三方合并与冲突提示：**地基已完成**（`merge.ts` 纯逻辑 + tombstone + 11 个单测，**未接线**）；
  尚缺：base 快照持久化与接线、冲突提示 UI、双端 Obsidian Sync 实测
- ~~`progress.json` 拆成按笔记文件，消除跨笔记覆盖~~ — **0.1.1 已完成**（`progress/<笔记>.md.json`，含旧文件自动迁移）
- ~~代码块（fenced / inline code）标注~~ — **0.1.2 已完成**（阅读视图含 `pre`，源码索引保留 fenced 内容，含单测与无头渲染断言）
- 移动端真机验收（长按菜单、抽屉、字号）
- ~~弹窗头部 × 直接删除批注 / 改色即时重绘~~ — **0.2.3 + 0.2.4 已完成**（× 删除可撤销；`recolorMarks` 内联变量 + 补绘）

**P1 · 价值功能**
- ~~阅读统计 / 书库视图（每篇划线数、旁注数、进度、最近阅读）~~ — **0.2.0 已完成**（侧栏“书库”标签，`library.ts` 纯聚合 + 6 单测）
- 全库导出（按笔记/标签/颜色/时间范围）+ 多模板导出
- 搜索增强（正则、颜色+标签组合、命中词高亮）— **0.2.2 已完成**（`search.ts` + 8 单测）

**P2 · 体验增强**
- 每日回顾 / 随机摘抄
- 标注重要度 / 星标 / 已复习
- 专注模式增强（只保留有标注段落）
- 侧栏键盘导航与无障碍（tabindex / Enter / 方向键）
- 导出 templates / 受管区同步（受“只新建不改写 .md”约束，需重新设计安全边界）

---

## 11. 变更摘要（近期）

| 日期 | 内容 |
| --- | --- |
| 2026-11-29 | 修复侧栏点击不跳转（活动叶）、Live Preview 跳转偏移；长引用「展开全文」；全库标题可点跳转 |
| 2026-11-29 | 覆盖合并；标签系统；批量操作 |
| 2026-11-29 | 删除撤销；`obsidian://reading-margin` 回链 |
| 2026-11-29 | 长文性能（压缩索引缓存 + 模糊预算）；侧栏分页 |
| 2026-11-29 | 置顶（pin） |
| 2026-11-29 | 专注模式、侧栏密度、连续标注 |
| 2026-11-29 | 官方 Sync 兼容：可见目录 `reading-margin/` + 自动迁移 |
| 2026-11-29 | 工具条横/竖排列；多步撤销；阅读位置图片校正；手机跳转收抽屉 |
| 2026-11-30 | 右键/长按直接操作菜单；全库“文章块”分组 |
| 2026-11-30 | 侧栏引用按原文还原 Markdown 与换行；字号设置 |
| 2026-12-09 | 阅读位置改为**按笔记分文件**（`progress/<笔记>.md.json`）+ 旧 `progress.json` 自动拆分迁移；重命名/删除同步处理；新增 5 个单测（54/54） |
| 2026-12-09 | **代码块可标注**：阅读视图纳入 `pre`、`source-index` 保留 fenced 代码内容（保留行内代码），两模式锚点互通；新增 4 个 source-index 单测 + 无头渲染代码块断言（58/58） |
| 2026-12-09 | 三方合并**地基**：新增 `merge.ts`（base/local/remote 三方合并 + tombstone，偏向保留数据），`NoteHighlightFile` 加可选 `tombstones`；11 个单测（69/69）。**未接线**，等双端同步实测 |
| 2026-12-09 | P1 **书库 / 阅读统计**：侧栏新增“书库”标签（每篇标注数 / 旁注数 / 阅读进度条 / 最近阅读，点击打开），新增 `library.ts` 纯聚合 + 6 单测（75/75） |
| 2026-12-09 | **通用撤销**：`store` 在每次标注变更前记录快照，撤销可回退新建 / 改色 / 覆盖合并 / 删除 / 清空（最多 60 步，跨笔记）；6 个撤销单测 |
| 2026-12-09 | 书库增强：排序（最近阅读 / 标注数 / 进度 / 名称）+ 只看有旁注；4 个排序/筛选单测（85/85） |
| 2026-12-09 | **批量撤销合并为一步**：`store` 增加 `begin/endHistoryGroup()`，批量删除/批量改色合并成单个撤销步；2 个分组单测 |
| 2026-12-09 | **搜索增强**：`search.ts` 支持正则 `/…/`、`tag:`、`color:` 组合与命中词高亮；8 个单测（95/95） |
| 2026-12-09 | **失效标注重新定位**：失效条目「重新定位」→ 在笔记里选中新位置即改写锚点（`beginReanchor` / `reanchorToCapture`）；已用 Obsidian CLI 真机验证 |
| 2026-12-11 | 弹窗头部 **× 改为“删除该批注”**（点一下即删，随后可「撤销上一步」恢复）；**改色即时重绘正文**（`recolorMarks`，阅读视图与实时预览）；新增无头“改色重绘”断言。0.2.3 |
| 2026-12-11 | 改色重绘加固：`recolorMarks` 同时写内联 `--rm-c/--rm-c-fill` 变量并在 120/450ms 补绘，避免重绘时序覆盖；设置页显示当前版本号（便于确认多端加载的是哪一版）。0.2.4 |

---

## 12. 命令与设置速查

命令（`reading-margin-*`）：`highlight`、`highlight-red/yellow/green/blue/purple`、`sidebar`、`next`、`prev`、
`export`、`copy`、`clear`、`undo-delete`、`position`、`toggle-marks`、`focus`。

设置项（`MarginSettings`）：`language`、`defaultColor`、`colors`、`fillOpacity`、`style`、
`showSelectionToolbar`、`toolbarLayout`、`autoOpenSidebar`、`rememberPosition`、`continuousHighlight`、
`sidebarDensity`、`sidebarFontSize`、`keepDeletedNotes`、`storageFolder`、`exportFolder`、
`includeNoteInExport`、`openExportAfterCreate`。

---

## 13. 交接检查清单

- [ ] `npm install` 完成，`node_modules` 存在
- [ ] `npm test` 95/95 通过
- [ ] 版本与 Release 一致（当前 `0.2.4`；手机端设置页顶部显示 `v0.2.4`）
- [ ] `npm run build` 通过
- [ ] 产物已复制到测试库，哈希与本文件第 2 节一致
- [ ] 用户已 `Ctrl+R` 重载，侧栏可打开、标注可读写
- [ ] 测试库数据在 `reading-margin/`（不是 `.reading-margin/`）
- [ ] 主库未被动过
