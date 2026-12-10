# 验证记录

环境：Windows，Obsidian **1.15.1 与 1.10.6**，独立临时仓库（不接触日常库），Chrome 无头渲染。

## 单元测试

```bash
npm test
```

95 项通过，覆盖：

- 精确 / 重复引用 / 文本前插 / 跨行 / 去空格 / 模糊 / 失效
- Markdown 语法剥离与原文偏移互转（`buildSourceIndex`，含 fenced 代码保留 / 围栏行剔除 / 行内代码）
- 三方合并纯逻辑（base/local/remote + tombstone：单边改动、双边冲突、删除传播、删除后重加、无意见不丢数据）
- 书库聚合（按笔记分组、标注/旁注计数、进度与最近阅读、排序与只看有旁注、按标题/引文/旁注/标签过滤）
- 搜索（普通词 / 正则 / `tag:` / `color:` 组合、命中范围与重叠合并、无效正则兜底）
- 通用撤销（新建 / 编辑 / 删除 / replaceAll / clear、批量合并为一步、分组只记首次快照）
- 标题路径、重叠标色绘制顺序
- sidecar 写入、更新、删除回收、重命名迁移、损坏文件兜底、全库扫描、阅读位置
- 导出 Markdown 的内容与顺序
- 安全扫描：源码里不允许出现 `vault.modify` / `vault.process` / `editor.replace`，
  只有 `store.ts` 写 `.json`，只有 `export.ts` 新建库内文件

## 无头 Chrome 渲染

```bash
npm run test:ui
```

9 项通过：五条标注上色（含代码块内一条，绘制在 `pre` 内）、颜色齐全、原文文本不变、无嵌套标注、重复渲染幂等、
改写后只产生一条失效、失效不绘制、标题路径正确。截图：

- `docs/preview-desktop.png`
- `docs/preview-mobile.png`

## 真实 Obsidian 1.15.1

在独立实例（`--remote-debugging-port=9333` + 独立配置目录）中运行
`npm run test:obsidian`，15 项通过：

| 检查 | 结果 |
| --- | --- |
| 笔记以阅读视图打开 | 通过 |
| 插件加载（id / version） | 通过 |
| 选中文字被捕获为标注 | 通过 |
| 阅读视图出现 `mark` | 通过 |
| 标注写入 sidecar | 通过 |
| 四条标注全部绘制 | 通过 |
| 红/绿/黄/蓝四种颜色 | 通过 |
| 侧栏列出全部标注 | 通过 |
| 点击标注打开旁注 | 通过 |
| 清空缓存并 `refreshAllViews` 后仍在 | 通过 |
| Markdown 原文逐字节未变 | 通过（169 → 169） |
| sidecar JSON 存在且包含旁注 | 通过 |
| 原文不含插件标记 | 通过 |

另外手工验证（同样通过 CDP 驱动，不移动鼠标）：

- 选中 → 浮动工具条出现（5 个颜色按钮）→ 点击紫色 → 侧栏与正文同步出现新标注
- 旁注 textarea 输入后 500ms 自动保存，侧栏同步显示
- 旁注弹窗里改色后正文颜色立即变化
- 点正文标注 → 弹窗出现在该标注附近（未超出视口）
- 侧栏每项的“⋯”菜单：跳到原文 / 添加旁注 / 复制 / 五种颜色 / 删除，共 9 项
- 点正文标注 → 弹窗出现，侧栏同步滚到对应卡片
- 筛选：全部 4 / 有旁注 1 / 四色各 1；点“有旁注”只剩 1 条
- 章节分组：三组分别 1 / 2 / 1 条；点标题折叠后条目数 4 → 3，再点恢复 4
- 排序：切到“最新在先”后第一条变为最后创建的标注
- 隐藏正文标注：`body.rm-hide-marks` 生效，`mark` 背景变为透明；再点恢复颜色
- 失效筛选：注入一条找不到原文的标注后出现“失效 1”，筛选只剩它；删除后筛选自动回到“全部”
- 导出生成 `阅读边注/验收文章 标注.md`，原文未变

侧栏在 Obsidian 1.10.6 深色主题下单独截图复核：Obsidian 主题的
`button`/`input` 默认样式不再覆盖搜索框、分段标签和颜色筛选；分段标签改为
文字下划线，条目操作收进一个“⋯”。截图：

- `docs/preview-desktop.png`（阅读视图 + 侧栏）
- `docs/preview-popover.png`（旁注弹窗）
- `docs/preview-mobile-sidebar.png`（手机宽度侧栏）

## Obsidian CLI 真机（0.2.2，TestOB）

用 `obsidian` CLI 在已安装 0.2.2 的测试库验证（重载后 `dev:errors` 无报错）：

- **失效标注重新定位**：在一篇一次性 ASCII 笔记上 `beginReanchor` → 选区 capture →
  `reanchorToCapture`，锚点由 `gone gone gone` 改为 `zeta eta theta`，reanchor 状态清空。
- **搜索命中高亮**：查询 `zeta` 后 `dev:dom` 读到 `.rm-hit` 文本为 `zeta`，
  侧栏条目引文为 `zeta eta theta`，条目数 1。
- 测试后已删除该一次性笔记与其 sidecar。

## 未覆盖

- iOS / Android 真机触摸（无头模拟了 390px 宽度与移动样式，但系统选择菜单、
  键盘顶起、安全区需要真机确认）
- Obsidian Sync / 第三方同步的双设备并发
- PDF / EPUB（本插件不支持）