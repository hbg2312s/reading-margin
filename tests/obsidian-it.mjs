/**
 * Drives a running Obsidian instance over CDP (launch with
 * `--remote-debugging-port=9333`) and checks the real plugin end to end.
 * Usage: node tests/obsidian-it.mjs [port] [notePath]
 */
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";

const PORT = Number(process.argv[2] || 9333);
const NOTE = process.argv[3] || "验收文章.md";
const VAULT = process.env.RM_VAULT || "F:\\AppCaches\\Temp\\opencode\\rm-it\\vault";
const SHOT_DIR = "F:\\AppCaches\\Temp\\opencode";

const delay = (ms) => new Promise((done) => setTimeout(done, ms));

async function connect() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((item) => item.type === "page" && item.url.includes("index.html"));
  if (!page) throw new Error("Obsidian vault window not found");
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((done, fail) => {
    socket.addEventListener("open", done, { once: true });
    socket.addEventListener("error", fail, { once: true });
  });
  let id = 0;
  const pending = new Map();
  const logs = [];
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.method === "Runtime.consoleAPICalled") {
      logs.push(`${message.params.type}: ${(message.params.args || []).map((arg) => arg.value ?? arg.description).join(" ")}`);
    }
    if (message.method === "Runtime.exceptionThrown") {
      logs.push(`EXCEPTION: ${message.params.exceptionDetails?.exception?.description || message.params.exceptionDetails?.text}`);
    }
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    clearTimeout(request.timer);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
  });
  const cdp = (method, params = {}) => new Promise((done, fail) => {
    const requestId = ++id;
    const timer = setTimeout(() => {
      pending.delete(requestId);
      fail(new Error(`${method} timed out`));
    }, 20000);
    pending.set(requestId, { resolve: done, reject: fail, timer });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  await cdp("Runtime.enable");
  await cdp("Page.enable");
  const evaluate = async (expression) => {
    const result = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) {
      const description = result.exceptionDetails.exception?.description || result.exceptionDetails.text;
      throw new Error(`evaluate failed: ${description}`);
    }
    return result.result.value;
  };
  return { cdp, evaluate, logs, close: () => socket.close() };
}

function hash(text) {
  return createHash("sha256").update(text).digest("hex");
}

async function main() {
  const before = await readFile(resolve(VAULT, NOTE), "utf8");
  const beforeHash = hash(before);
  const obsidian = await connect();
  const { evaluate, cdp, logs } = obsidian;
  const checks = [];
  const check = (name, ok, detail) => {
    checks.push({ name, ok, detail });
    if (!ok) process.exitCode = 1;
  };

  try {
    const notePath = JSON.stringify(NOTE);
    await evaluate(`(async () => {
      const file = app.vault.getAbstractFileByPath(${notePath});
      if (!file) throw new Error("note missing");
      await app.workspace.getLeaf(false).openFile(file);
      await new Promise((done) => setTimeout(done, 600));
      const view = app.workspace.getLeavesOfType("markdown").map((leaf) => leaf.view).find((item) => item.file && item.file.path === ${notePath});
      if (view && view.getMode() !== "preview") app.commands.executeCommandById("markdown:toggle-preview");
      await new Promise((done) => setTimeout(done, 700));
      return view?.getMode() || "unknown";
    })()`);

    const mode = await evaluate(`app.workspace.getLeavesOfType("markdown").map((leaf) => leaf.view).find((item) => item.file && item.file.path === ${notePath})?.getMode()`);
    check("note opens in reading view", mode === "preview", mode);

    const plugin = await evaluate(`(async () => {
      const p = app.plugins.plugins["reading-margin"];
      return p ? { id: p.manifest.id, version: p.manifest.version } : null;
    })()`);
    check("plugin loaded in Obsidian", plugin?.id === "reading-margin", JSON.stringify(plugin));

    const baseline = await evaluate(`(async () => {
      const p = app.plugins.plugins["reading-margin"];
      const data = await p.store.load(${JSON.stringify(NOTE)});
      return data ? data.highlights.length : 0;
    })()`);
    check("existing annotations counted", Number.isFinite(baseline), baseline);

    const quote = "真正让人记住的，往往不是整篇文章，而是那几句被标出来的话。";
    const result = await evaluate(`(async () => {
      const p = app.plugins.plugins["reading-margin"];
      const preview = document.querySelector(".markdown-preview-view");
      const quote = ${JSON.stringify(quote)};
      const paragraph = Array.from(preview.querySelectorAll("p")).find((node) => node.textContent.includes(quote));
      if (!paragraph) throw new Error("paragraph not found");
      const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
      let node, target = null, offset = -1;
      while ((node = walker.nextNode())) {
        const index = (node.nodeValue || "").indexOf(quote);
        if (index >= 0) { target = node; offset = index; break; }
      }
      if (!target) throw new Error("quote text node not found");
      const range = document.createRange();
      range.setStart(target, offset);
      range.setEnd(target, offset + quote.length);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      await new Promise((done) => setTimeout(done, 200));
      const capture = p.selection.captureSilently();
      if (!capture) throw new Error("capture is empty");
      await p.createHighlightFromCapture(capture, "red", false);
      await new Promise((done) => setTimeout(done, 700));
      return {
        quote: capture.anchor.quote,
        marks: preview.querySelectorAll("mark.rm-hl[data-rm-id]").length,
        stored: p.store.highlightsFor(${notePath})?.length || 0,
      };
    })()`);
    check("selection captured as a highlight", result?.quote === quote, JSON.stringify(result));
    check("highlight painted in reading view", result?.marks === baseline + 1, result?.marks);
    check("highlight stored", result?.stored === baseline + 1, result?.stored);

    // Add three more highlights, including one with a margin note.
    const extras = [
      ["标注不是摘抄，而是把阅读时的判断留在原文旁边。", "green", ""],
      ["如果标注写进了原文，换一个工具就变成了负担。", "yellow", "所以必须存到独立文件，原文只负责阅读。"],
      ["侧栏不是第二份正文。", "blue", ""],
    ];
    for (const [text, color, note] of extras) {
      await evaluate(`(async () => {
        const p = app.plugins.plugins["reading-margin"];
        const preview = document.querySelector(".markdown-preview-view");
        const quote = ${JSON.stringify(text)};
        const element = Array.from(preview.querySelectorAll("p,li")).find((node) => node.textContent.includes(quote));
        if (!element) throw new Error("element not found: " + quote);
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        let node, target = null, offset = -1;
        while ((node = walker.nextNode())) {
          const index = (node.nodeValue || "").indexOf(quote);
          if (index >= 0) { target = node; offset = index; break; }
        }
        if (!target) throw new Error("text node not found: " + quote);
        const range = document.createRange();
        range.setStart(target, offset);
        range.setEnd(target, offset + quote.length);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        await new Promise((done) => setTimeout(done, 120));
        const capture = p.selection.captureSilently();
        await p.createHighlightFromCapture(capture, ${JSON.stringify(color)}, false);
        await new Promise((done) => setTimeout(done, 250));
        const stored = p.store.highlightsFor(${notePath}) || [];
        const added = stored.find((item) => item.anchor.quote === ${JSON.stringify(text)});
        if (added && ${JSON.stringify(note)}) await p.updateHighlight(${notePath}, added.id, { note: ${JSON.stringify(note)} });
        return true;
      })()`);
    }
    await delay(600);

    const painted = await evaluate(`document.querySelectorAll("mark.rm-hl[data-rm-id]").length`);
    check("four highlights painted", painted === baseline + 4, painted);

    const noteMarks = await evaluate(`Array.from(document.querySelectorAll("mark.rm-hl")).map((mark) => mark.className)`);
    check("colors rendered", ["rm-c-red", "rm-c-green", "rm-c-yellow", "rm-c-blue"].every((name) => noteMarks.some((cls) => cls.includes(name))), noteMarks.join(","));

    await evaluate(`(async () => { await app.plugins.plugins["reading-margin"].openSidebar(); await new Promise((done) => setTimeout(done, 600)); })()`);
    const sidebar = await evaluate(`(() => {
      const view = document.querySelector(".rm-sidebar");
      return view ? { items: view.querySelectorAll(".rm-item").length, title: view.querySelector(".rm-sidebar-title")?.textContent } : null;
    })()`);
    check("sidebar lists every highlight", sidebar?.items === baseline + 4, JSON.stringify(sidebar));

    // Screenshot the real Obsidian window (page area) at desktop size.
    await cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 920, deviceScaleFactor: 1.5, mobile: false });
    await delay(600);
    const shot = await cdp("Page.captureScreenshot", { format: "png" });
    await writeFile(resolve(SHOT_DIR, "reading-margin-real-desktop.png"), Buffer.from(shot.data, "base64"));

    const popover = await evaluate(`(async () => {
      const p = app.plugins.plugins["reading-margin"];
      const stored = p.store.highlightsFor(${notePath}) || [];
      const target = stored.find((item) => item.color === "yellow");
      const mark = document.querySelector('mark[data-rm-id="' + target.id + '"]');
      p.popover.open(${notePath}, target, mark);
      await new Promise((done) => setTimeout(done, 400));
      return { open: !!document.querySelector(".rm-popover"), note: !!document.querySelector(".rm-popover-note") };
    })()`);
    check("popover opens on a highlight", popover?.open === true && popover?.note === true, JSON.stringify(popover));
    await delay(300);
    const shot2 = await cdp("Page.captureScreenshot", { format: "png" });
    await writeFile(resolve(SHOT_DIR, "reading-margin-real-popover.png"), Buffer.from(shot2.data, "base64"));

    // Persistence: drop every cache, close and reopen the note.
    await evaluate(`(async () => {
      const p = app.plugins.plugins["reading-margin"];
      p.popover.close();
      p.store.cache.clear();
      p.store.invalidateAll();
      await p.refreshAllViews(true);
      await new Promise((done) => setTimeout(done, 900));
      return true;
    })()`);
    const reopened = await evaluate(`(async () => {
      const p = app.plugins.plugins["reading-margin"];
      const data = await p.store.scanAll(true);
      return { entries: data.length, marks: document.querySelectorAll("mark.rm-hl[data-rm-id]").length };
    })()`);
    check("highlights survive a cache drop", reopened?.entries === baseline + 4, JSON.stringify(reopened));

    const after = await readFile(resolve(VAULT, NOTE), "utf8");
    check("Markdown source unchanged byte for byte", hash(after) === beforeHash, `${before.length} -> ${after.length}`);

    const sidecar = await readFile(resolve(VAULT, "reading-margin", "files", `${NOTE}.json`), "utf8").catch(() => "");
    check("sidecar JSON exists outside the note", sidecar.includes('"highlights"') && sidecar.includes("真正让人记住"), sidecar.length);
    check("sidecar contains the margin note", sidecar.includes("所以必须存到独立文件"), sidecar.includes("独立文件"));

    const sourceHasMarkup = after.includes("rm-hl") || after.includes("<mark") || after.includes("reading-margin");
    check("no plugin markup in the note", !sourceHasMarkup, sourceHasMarkup);

    console.log(JSON.stringify({ checks, logs: logs.slice(-12) }, null, 2));
    console.log(`shots: ${resolve(SHOT_DIR, "reading-margin-real-desktop.png")}`);
  } finally {
    obsidian.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});