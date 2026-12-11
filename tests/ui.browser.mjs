import esbuild from "esbuild";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

const delay = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
const CHROME = process.env.CHROME_BIN || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

async function bundle() {
  await mkdir("tests/.build", { recursive: true });
  await esbuild.build({
    entryPoints: ["tests/fixtures/dom-checks.ts"],
    bundle: true,
    format: "iife",
    target: "es2020",
    outfile: "tests/.build/dom-checks.js",
    logLevel: "warning",
  });
}

async function launchChrome(profileDir) {
  const browser = spawn(CHROME, [
    "--headless=new",
    "--disable-gpu",
    "--disable-background-networking",
    "--disable-component-update",
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    `--user-data-dir=${join(profileDir, "profile")}`,
    "--remote-debugging-port=0",
    "about:blank",
  ], { stdio: "ignore" });

  let port;
  for (let attempt = 0; attempt < 150 && !port; attempt++) {
    try {
      port = (await readFile(join(profileDir, "profile", "DevToolsActivePort"), "utf8")).split("\n")[0];
    } catch {
      await delay(100);
    }
  }
  if (!port) throw new Error("isolated Chrome did not start");

  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const socket = new WebSocket(pages.find((page) => page.type === "page").webSocketDebuggerUrl);
  await new Promise((resolvePromise, reject) => {
    socket.addEventListener("open", resolvePromise, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });

  let nextId = 0;
  const pending = new Map();
  socket.addEventListener("message", (event) => {
    const response = JSON.parse(event.data);
    const request = pending.get(response.id);
    if (!request) return;
    pending.delete(response.id);
    clearTimeout(request.timer);
    if (response.error) request.reject(new Error(response.error.message));
    else request.resolve(response.result);
  });

  return {
    socket,
    browser,
    cdp(method, params = {}) {
      return new Promise((resolvePromise, reject) => {
        const id = ++nextId;
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`${method} timed out`));
        }, 15000);
        pending.set(id, { resolve: resolvePromise, reject, timer });
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
  };
}

const ARTICLE = `
<h1>为什么长文需要在原文旁边做标记</h1>
<p>读公众号、读电子书，真正让人记住的，往往不是整篇文章，而是那几句被标出来的话。标色的动作很小，但它把“这里值得再看一眼”这个判断留了下来。</p>
<h2>一、标记的两种做法</h2>
<p>一种是把标记写进原文，比如 <code>==高亮==</code>；另一种是把标记放在原文旁边，原文保持干净。标注不是摘抄，而是把阅读时的判断留在原文旁边。<strong>如果标注写进了原文，换一个工具就变成了负担。</strong></p>
<blockquote><p>真正的阅读不是把每一句都记住，而是知道哪一句值得回来。</p></blockquote>
<h2>二、侧栏应该回答什么</h2>
<p>侧栏不是第二份正文。它只回答三个问题：我标过哪些地方、我当时在想什么、现在还能不能回到那句话。一篇长文真正有价值的，是你读完之后仍然愿意再看一眼的地方。</p>
<div class="callout" data-callout="example"><div class="callout-title"><div class="callout-title-inner">例子 · 一篇关于岛屿与密室的文章</div></div><div class="callout-content"><p>你标了“岛屿本身就是大自然提前完成的密室”，三个月后打开侧栏，仍然能看见这句话，并且一键回到原文。</p></div></div>
<ul><li>标色要快：选中、点一下颜色，不打开任何对话框。</li><li>旁注要轻：想写就写，不写也不影响标色。</li><li>原文要干净：删除插件之后，Markdown 仍然是原来的 Markdown。</li></ul>
<table><thead><tr><th>动作</th><th>桌面</th><th>手机</th></tr></thead><tbody><tr><td>标色</td><td>选中后点工具条</td><td>选中后点底部工具条</td></tr><tr><td>写旁注</td><td>点标注或侧栏</td><td>点底部“旁注”</td></tr></tbody></table>
<pre><code>const total = items.length; // 统计条目</code></pre>
<p>所以这个插件最终只做三件事：把颜色画在文字上，把标注列在侧栏里，把原文留在原地。</p>`;

const SIDEBAR = `
<div class="sidebar-shell"><div class="rm-sidebar">
  <div class="rm-sidebar-head">
    <div class="rm-sidebar-title-row"><span class="rm-sidebar-title">为什么长文需要在原文旁边做标记</span><span class="rm-spacer"></span><span class="rm-count">4 条 · 1 旁注</span><button class="rm-icon-button" aria-label="更多操作">⋯</button></div>
    <div class="rm-segmented"><button class="rm-segment is-active">本篇</button><button class="rm-segment">全库</button></div>
    <label class="rm-search-box"><span class="rm-search-icon"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></span><input class="rm-search" placeholder="搜索标注或旁注…"></label>
    <div class="rm-filters"><button class="rm-filter is-active">全部 4</button><button class="rm-filter">有旁注 1</button><button class="rm-filter rm-filter-color"><span class="rm-color-dot" style="--rm-c:var(--rm-red)"></span>1</button><button class="rm-filter rm-filter-color"><span class="rm-color-dot" style="--rm-c:var(--rm-green)"></span>1</button><button class="rm-filter rm-filter-color"><span class="rm-color-dot" style="--rm-c:var(--rm-yellow)"></span>1</button><button class="rm-filter rm-filter-color"><span class="rm-color-dot" style="--rm-c:var(--rm-blue)"></span>1</button></div>
  </div>
  <div class="rm-sidebar-list">
    <div class="rm-group"><button class="rm-group-toggle"><span class="rm-group-chevron">▾</span><span class="rm-group-text">真实环境验收</span><span class="rm-group-count">1</span></button></div>
    <div class="rm-item" style="--rm-c:var(--rm-red)">
      <span class="rm-item-color"></span>
      <div class="rm-item-body"><div class="rm-item-quote">真正让人记住的，往往不是整篇文章，而是那几句被标出来的话。</div><div class="rm-item-meta"><span>2026/11/29 21:15</span></div></div>
      <button class="rm-icon-button rm-item-more" style="opacity:1" aria-label="更多操作">⋯</button>
    </div>
    <div class="rm-group"><button class="rm-group-toggle"><span class="rm-group-chevron">▾</span><span class="rm-group-text">一、标记的做法</span><span class="rm-group-count">2</span></button></div>
    <div class="rm-item" style="--rm-c:var(--rm-green)">
      <span class="rm-item-color"></span>
      <div class="rm-item-body"><div class="rm-item-quote">标注不是摘抄，而是把阅读时的判断留在原文旁边。</div><div class="rm-item-meta"><span>2026/11/29 21:15</span></div></div>
      <button class="rm-icon-button rm-item-more" aria-label="更多操作">⋯</button>
    </div>
    <div class="rm-item" style="--rm-c:var(--rm-yellow)">
      <span class="rm-item-color"></span>
      <div class="rm-item-body"><div class="rm-item-quote">如果标注写进了原文，换一个工具就变成了负担。</div><div class="rm-item-note">所以必须存到独立文件，原文只负责阅读。</div><div class="rm-item-meta"><span>2026/11/29 21:15</span></div></div>
      <button class="rm-icon-button rm-item-more" aria-label="更多操作">⋯</button>
    </div>
    <div class="rm-group"><button class="rm-group-toggle"><span class="rm-group-chevron">▾</span><span class="rm-group-text">二、侧栏</span><span class="rm-group-count">1</span></button></div>
    <div class="rm-item" style="--rm-c:var(--rm-blue)">
      <span class="rm-item-color"></span>
      <div class="rm-item-body"><div class="rm-item-quote">侧栏不是第二份正文。</div><div class="rm-item-meta"><span>2026/11/29 21:15</span></div></div>
      <button class="rm-icon-button rm-item-more" aria-label="更多操作">⋯</button>
    </div>
  </div>
</div></div>`;

const PILL = `
<div class="rm-pill" style="left:520px;top:318px">
  <div class="rm-pill-colors">
    <button class="rm-swatch" style="--rm-c:var(--rm-red)"><span class="rm-swatch-dot"></span></button>
    <button class="rm-swatch" style="--rm-c:var(--rm-yellow)"><span class="rm-swatch-dot"></span></button>
    <button class="rm-swatch" style="--rm-c:var(--rm-green)"><span class="rm-swatch-dot"></span></button>
    <button class="rm-swatch" style="--rm-c:var(--rm-blue)"><span class="rm-swatch-dot"></span></button>
    <button class="rm-swatch" style="--rm-c:var(--rm-purple)"><span class="rm-swatch-dot"></span></button>
  </div>
  <span class="rm-pill-sep"></span><button class="rm-pill-action">旁注</button>
</div>`;

const POPOVER = `
<div class="rm-popover" style="left:250px;top:470px;--rm-c:var(--rm-yellow)">
  <div class="rm-popover-head"><span class="rm-color-dot" style="--rm-c:var(--rm-yellow)"></span><span class="rm-popover-title">旁注</span><button class="rm-icon-button rm-popover-close">×</button></div>
  <blockquote class="rm-popover-quote">如果标注写进了原文，换一个工具就变成了负担。</blockquote>
  <textarea class="rm-popover-note" rows="3">所以必须存到独立文件，原文只负责阅读。</textarea>
  <div class="rm-popover-colors">
    <button class="rm-swatch" style="--rm-c:var(--rm-red)"><span class="rm-swatch-dot"></span></button>
    <button class="rm-swatch" style="--rm-c:var(--rm-yellow)"><span class="rm-swatch-dot"></span></button>
    <button class="rm-swatch is-active" style="--rm-c:var(--rm-green)"><span class="rm-swatch-dot"></span></button>
    <button class="rm-swatch" style="--rm-c:var(--rm-blue)"><span class="rm-swatch-dot"></span></button>
    <button class="rm-swatch" style="--rm-c:var(--rm-purple)"><span class="rm-swatch-dot"></span></button>
  </div>
  <div class="rm-popover-foot"><span class="rm-popover-meta">标注于 2026/11/29 18:22</span><div class="rm-popover-actions"><button class="rm-text-button">复制引用</button><button class="rm-text-button rm-danger">删除</button></div></div>
</div>`;

function pageHtml(css, script) {
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>Reading Margin preview</title>
<style>
:root {
  --background-primary: #ffffff;
  --background-secondary: #f6f7f8;
  --background-modifier-border: #e4e6ea;
  --background-modifier-hover: rgba(0,0,0,.055);
  --text-normal: #22252a;
  --text-muted: #6b7280;
  --text-faint: #9aa0a6;
  --text-error: #d8504a;
  --text-warning: #b07a1f;
  --text-on-accent: #fff;
  --interactive-accent: #6478e6;
  --shadow-s: 0 1px 3px rgba(0,0,0,.06);
  --layer-popover: 1000;
  --font-interface: -apple-system, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif;
  --rm-opacity: 30%;
  --rm-red: #f2555a;
  --rm-yellow: #e9b949;
  --rm-green: #35b56f;
  --rm-blue: #4c8dff;
  --rm-purple: #a76bdd;
  --rm-red-fill: rgba(242, 85, 90, 0.3);
  --rm-red-fill-strong: rgba(242, 85, 90, 0.55);
  --rm-yellow-fill: rgba(233, 185, 73, 0.3);
  --rm-yellow-fill-strong: rgba(233, 185, 73, 0.55);
  --rm-green-fill: rgba(53, 181, 111, 0.3);
  --rm-green-fill-strong: rgba(53, 181, 111, 0.55);
  --rm-blue-fill: rgba(76, 141, 255, 0.3);
  --rm-blue-fill-strong: rgba(76, 141, 255, 0.55);
  --rm-purple-fill: rgba(167, 107, 221, 0.3);
  --rm-purple-fill-strong: rgba(167, 107, 221, 0.55);
}
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; height: 100%; }
body {
  font-family: -apple-system, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif;
  background: var(--background-primary);
  color: var(--text-normal);
  font-size: 16px;
}
.app { display: flex; height: 100vh; }
.view { flex: 1; overflow: hidden; display: flex; justify-content: center; }
.markdown-preview-view { width: 100%; max-width: 760px; height: 100%; overflow-y: auto; padding: 48px 56px 120px; }
.markdown-preview-sizer { font-size: 17px; line-height: 1.9; }
h1 { font-size: 1.8em; line-height: 1.35; margin: 0 0 .7em; letter-spacing: -.01em; }
h2 { font-size: 1.24em; margin: 1.9em 0 .7em; }
p { margin: 0 0 1em; }
blockquote { margin: 1.2em 0; padding: .6em 1em; border-left: 3px solid var(--background-modifier-border); background: var(--background-secondary); color: var(--text-muted); border-radius: 4px; }
blockquote p { margin: 0; }
code { background: var(--background-secondary); padding: .1em .35em; border-radius: 4px; font-size: .9em; }
ul { padding-left: 1.4em; }
li { margin: .35em 0; }
table { width: 100%; border-collapse: collapse; margin: 1.2em 0; font-size: .92em; }
th, td { border: 1px solid var(--background-modifier-border); padding: .45em .7em; text-align: left; }
th { background: var(--background-secondary); }
.callout { margin: 1.2em 0; padding: .7em 1em; border-radius: 8px; background: color-mix(in srgb, #6b8afd 8%, transparent); border: 1px solid color-mix(in srgb, #6b8afd 25%, transparent); }
.callout-title { font-weight: 600; font-size: .9em; margin-bottom: .25em; color: #4f6ae0; }
.callout-content p { margin: 0; font-size: .95em; }
.sidebar-shell { width: 338px; flex: none; height: 100vh; border-left: 1px solid var(--background-modifier-border); background: var(--background-primary); }
body.preview-mobile .sidebar-shell { display: none; }
body.preview-mobile .markdown-preview-view { padding: 26px 20px 140px; }
body.preview-mobile .markdown-preview-sizer { font-size: 16px; line-height: 1.85; }
body.preview-mobile .rm-pill { left: 50% !important; top: auto !important; bottom: 84px !important; transform: translateX(-50%); }
body.preview-mobile .rm-popover { left: 0 !important; right: 0; top: auto !important; bottom: 0 !important; width: 100%; max-width: none; border-radius: 16px 16px 0 0; }
${css}
</style></head>
<body class="rm-enabled"><div class="app"><main class="view"><div class="markdown-preview-view"><div class="markdown-preview-sizer" id="article">${ARTICLE}</div></div></main>${SIDEBAR}</div>${PILL}${POPOVER}
<div id="layout-result" hidden></div>
<script>window.addEventListener("error", (event) => { const box = document.getElementById("layout-result"); if (box) { box.dataset.error = String(event.message || event.error); box.textContent = JSON.stringify({ error: String(event.error?.stack || event.message) }); } });</script>
<script>${script}</script></body></html>`;
}

function screenshotPath(name) {
  return resolve("F:/AppCaches/Temp/opencode", name);
}

async function main() {
  await bundle();
  const css = await readFile("styles.css", "utf8");
  const script = await readFile("tests/.build/dom-checks.js", "utf8");
  const directory = await mkdtemp(join(tmpdir(), "rm-ui-"));
  const file = join(directory, "index.html");
  await writeFile(file, pageHtml(css, script));

  const chrome = await launchChrome(directory);
  const { cdp } = chrome;
  let failed = false;
  try {
    await cdp("Page.enable");
    await cdp("Runtime.enable");
    await cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 980, deviceScaleFactor: 1.5, mobile: false });
    await cdp("Page.navigate", { url: pathToFileURL(file).href });

    let result = null;
    for (let attempt = 0; attempt < 120 && !result; attempt++) {
      const value = await cdp("Runtime.evaluate", {
        expression: `document.body.dataset.ready === "1" ? document.getElementById("layout-result").textContent : ""`,
        returnByValue: true,
      });
      if (value.result.value) result = JSON.parse(value.result.value);
      else await delay(50);
    }
    if (!result) {
      const error = await cdp("Runtime.evaluate", { expression: `document.getElementById("layout-result")?.textContent || document.body.dataset.ready || ""`, returnByValue: true });
      throw new Error(`browser fixture did not report a result: ${error.result.value}`);
    }

    const checks = [];
    const check = (name, ok, detail) => {
      checks.push({ name, ok, detail });
      if (!ok) failed = true;
    };
    check("five highlights painted", result.marks === 5, result.marks);
    check("all colors present", ["red", "green", "yellow", "blue", "purple"].every((color) => result.colors.includes(color)), result.colors.join(","));
    check("article text unchanged", result.textPreserved, result.textPreserved);
    check("no nested highlights", result.nestedMarks === 0, result.nestedMarks);
    check("re-render is idempotent", result.reportOnTwice === 5, result.reportOnTwice);
    check("code block highlight is painted inside pre", result.codeMarks === 1, result.codeMarks);
    check("colour change repaints the mark", result.recolour === true, result.recolour);
    check("changed text becomes one orphan", result.orphanCount === 1, result.orphanCount);
    check("orphan is not painted", result.orphanMarkCount === 0, result.orphanMarkCount);
    check("heading path captured", result.headingPaths.some((path) => path.join("/").includes("标记的两种做法")), JSON.stringify(result.headingPaths));

    await cdp("Runtime.evaluate", { expression: "document.fonts.ready.then(()=>true)", awaitPromise: true });
    await delay(400);
    const desktop = await cdp("Page.captureScreenshot", { format: "png" });
    await writeFile(screenshotPath("reading-margin-desktop.png"), Buffer.from(desktop.data, "base64"));

    await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await cdp("Runtime.evaluate", {
      expression: `document.body.classList.add('is-mobile','preview-mobile'); document.querySelector('.rm-popover').style.display='none'; document.querySelector('.rm-pill').classList.add('rm-pill-mobile'); document.querySelector('.rm-pill').removeAttribute('style');`,
    });
    await delay(500);
    const mobile = await cdp("Page.captureScreenshot", { format: "png" });
    await writeFile(screenshotPath("reading-margin-mobile.png"), Buffer.from(mobile.data, "base64"));

    await cdp("Runtime.evaluate", {
      expression: `(() => {
        document.querySelector(".view").style.display = "none";
        const shell = document.querySelector(".sidebar-shell");
        shell.style.display = "block";
        shell.style.width = "100%";
        shell.style.height = "844px";
        document.querySelector(".rm-popover").style.display = "none";
        document.querySelector(".rm-pill").style.display = "none";
        document.body.classList.add("is-mobile");
        return true;
      })()`,
    });
    await delay(400);
    const mobileSidebar = await cdp("Page.captureScreenshot", { format: "png" });
    await writeFile(screenshotPath("reading-margin-mobile-sidebar.png"), Buffer.from(mobileSidebar.data, "base64"));

    console.log(JSON.stringify({ report: result, checks }, null, 2));
    console.log(`desktop: ${screenshotPath("reading-margin-desktop.png")}`);
    console.log(`mobile: ${screenshotPath("reading-margin-mobile.png")}`);
    console.log(`mobile sidebar: ${screenshotPath("reading-margin-mobile-sidebar.png")}`);
  } finally {
    chrome.socket.close();
    chrome.browser.kill();
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  if (failed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});