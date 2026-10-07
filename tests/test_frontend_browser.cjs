// Optional browser integration check with sample records, no GPU or real user files.
// Requires Playwright and installed Chrome. --screenshots refreshes README UI previews.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "..");
const capture = process.argv.includes("--screenshots");
let files, done, runs, submissions, sequence;
function reset() {
  files = Array.from({ length: 165 }, (_, i) => `AI/landscapes/scene_${String(i + 1).padStart(3, "0")}.png`);
  done = new Set(); runs = new Map(); submissions = []; sequence = 0;
}
reset();
const json = (res, data, status = 200) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(data)); };
const appJs = `
const settings = new Map();
const source = {id:1,type:"LoadImage",comfyClass:"LoadImage",title:"First Frame",mode:0,widgets:[{name:"image",value:"AI/landscapes/scene_001.png",options:{values:[]}}],setDirtyCanvas(){}};
const writer = {id:3,type:"SaveVideo",comfyClass:"SaveVideo",title:"Final Video",mode:0};
export const app = { graph: {extra:{},_nodes:[source,writer],setDirtyCanvas(){}},
 ui:{settings:{getSettingValue:(id,fallback)=>settings.has(id)?settings.get(id):fallback,setSettingValue:async(id,value)=>settings.set(id,value)}},
 graphToPrompt:async()=>({output:{"1":{class_type:"LoadImage",inputs:{image:source.widgets[0].value}},"2":{class_type:"GenerateVideo",inputs:{image:["1",0],model:"original-model"}},"3":{class_type:"SaveVideo",inputs:{video:["2",0]}}},workflow:{nodes:[{id:1,type:"LoadImage",title:"First Frame",mode:0,widgets_values:[source.widgets[0].value]},{id:3,type:"SaveVideo",title:"Final Video",mode:0}],extra:structuredClone(app.graph.extra)}}),
 registerExtension:async(extension)=>{for(const setting of extension.settings||[])settings.set(setting.id,setting.defaultValue); await extension.setup?.(); window.previewReady=true;},
}; window.previewApp=app;
`;
const apiJs = `
export const api = new EventTarget();
window.previewApi = api;
api.apiURL = (url) => url;
api.fetchApi = (url, options) => fetch(url,options);
api.queuePrompt = async (number,data) => {const response=await fetch("/prompt",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const result=await response.json();if(!response.ok)throw new Error(result.error);setTimeout(()=>api.dispatchEvent(new CustomEvent("image_ledger_global_used",{detail:{marked:[{rel_path:data.output["1"].inputs.image}]}})),80);return result;};
`;
const html = `<!doctype html><html><head><meta charset="utf-8"><title>Image Ledger UI preview</title><style>
body{margin:0;background:#101720;color:#cedde8;font:16px system-ui}header{padding:18px 28px;border-bottom:1px solid #263a4b}main{padding:50px;max-width:700px}h1{font-size:34px}p{color:#9bb1c4;line-height:1.8}.flow{display:flex;gap:24px;margin-top:48px}.flow div{background:#1b2b3b;border:1px solid #3b5269;border-radius:10px;padding:20px}small{color:#819db4}</style></head><body><header>ComfyUI · Image Ledger</header><main><small>UI PREVIEW · SAMPLE RECORDS</small><h1>A source library with a memory.</h1><p>Choose your sources, run a batch, and keep the finished videos connected to their original images.</p><div class="flow"><div>First Frame<br>LoadImage #1</div><div>Image → Video</div><div>Final Video<br>SaveVideo #3</div></div></main><script type="module" src="/extensions/image-ledger/global_tracker.js"></script></body></html>`;

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    let body = {};
    if (req.method === "POST") { let raw = ""; for await (const chunk of req) raw += chunk; body = raw ? JSON.parse(raw) : {}; }
    if (url.pathname === "/") { res.writeHead(200, { "Content-Type": "text/html" }); return res.end(html); }
    if (url.pathname === "/scripts/app.js" || url.pathname === "/scripts/api.js") {
      res.writeHead(200, { "Content-Type": "text/javascript" }); return res.end(url.pathname.endsWith("app.js") ? appJs : apiJs);
    }
    if (url.pathname.startsWith("/extensions/image-ledger/")) {
      const name = url.pathname.split("/").pop();
      if (!["global_tracker.js", "ledger_core.js", "ledger_views.js"].includes(name)) return json(res, { error: "missing asset" }, 404);
      res.writeHead(200, { "Content-Type": "text/javascript" }); return res.end(await fs.readFile(path.join(root, "web", name)));
    }
    const folders = () => [{ path: "AI/landscapes", name: "landscapes", pending: files.filter((p) => !done.has(p)).length }];
    if (url.pathname.endsWith("/settings")) return json(res, { ok: true, settings: body });
    if (url.pathname.endsWith("/status")) return json(res, { ok: true, status: { done: done.size }, used: [...done], folders: folders(), recent: [], settings: { library_folder: "AI" } });
    if (url.pathname.endsWith("/batch_plan")) {
      const pending = files.filter((p) => !done.has(p));
      return json(res, { ok: true, paths: body.limit ? pending.slice(0, body.limit) : pending, total: pending.length });
    }
    if (url.pathname.endsWith("/list_folder")) {
      let pending = files.filter((p) => !done.has(p));
      const pendingTotal = pending.length;
      if (url.searchParams.get("q")) pending = pending.filter((p) => p.includes(url.searchParams.get("q")));
      if (url.searchParams.get("sort") === "name_desc") pending.reverse();
      const offset = Number(url.searchParams.get("offset") || 0), limit = Number(url.searchParams.get("limit") || 80);
      const page = pending.slice(offset, offset + limit);
      return json(res, { ok: true, total: pending.length, pending_total: pendingTotal, shown: page.length, offset, has_more: offset + page.length < pending.length, folders: folders(), items: page.map((p) => ({ path: p, name: path.basename(p), subpath: path.basename(p) })) });
    }
    if (url.pathname.endsWith("/thumb")) {
      const seed = Number((url.searchParams.get("path") || "001").match(/\d+/)?.[0] || 1);
      const hue = (seed * 37) % 360;
      res.writeHead(200, { "Content-Type": "image/svg+xml" });
      return res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="hsl(${hue},55%,25%)"/><stop offset="1" stop-color="hsl(${hue},65%,70%)"/></linearGradient></defs><rect width="512" height="512" fill="url(#sky)"/><circle cx="370" cy="130" r="50" fill="#ffe5b3"/><path d="M0 400 L150 200 L300 430 L430 270 L512 370 V512 H0" fill="hsl(${hue},30%,20%)"/><path d="M0 480 L230 350 L430 500 L512 430 V512 H0" fill="hsl(${hue},35%,12%)"/></svg>`);
    }
    if (url.pathname.endsWith("/stage")) {
      const run = { token: `run-${++sequence}`, state: "queued", source_path: body.path };
      runs.set(run.token, run);
      return json(res, { ok: true, load_name: body.path, source: body.path, run });
    }
    if (url.pathname === "/prompt") {
      submissions.push(body);
      const token = body.workflow.extra.image_ledger_run.token;
      const run = runs.get(token);
      run.prompt_id = `prompt-${sequence}`;
      setTimeout(() => { run.state = "done"; done.add(body.output["1"].inputs.image); }, 40);
      return json(res, { prompt_id: run.prompt_id });
    }
    if (url.pathname.includes("/run/")) {
      const run = runs.get(url.pathname.split("/").pop());
      if (body.action === "bind") run.prompt_id = body.prompt_id;
      return json(res, { ok: true, run });
    }
    if (url.pathname.endsWith("/history")) return json(res, { ok: true, total: 1, items: [{ rel_path: "AI/landscapes/scene_001.png", source: "AI/landscapes/scene_001.png", source_available: true, workflow_name: "Wan image-to-video · sample record", created_at: 1791327600, state: "done", sha256: "a".repeat(64), video: "" }] });
    if (url.pathname.endsWith("/reset")) return json(res, { ok: true, changed: true });
    if (url.pathname.endsWith("/random_pick")) return json(res, { ok: true, selected: files[0], image: { selected: files[0] }, folder: "AI/landscapes" });
    return json(res, { error: `Unhandled preview URL ${url.pathname}` }, 404);
  } catch (error) { json(res, { error: String(error) }, 500); }
});

(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ channel: process.env.LEDGER_BROWSER_CHANNEL || "chrome", headless: true });
    for (const locale of ["en-US", "zh-CN"]) {
      reset();
      const context = await browser.newContext({ locale, viewport: { width: 1440, height: 1000 } });
      const page = await context.newPage();
      const errors = [];
      page.setDefaultTimeout(10000);
      page.on("pageerror", (error) => errors.push(String(error)));
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.previewReady);
      const panel = page.locator("#image_ledger-global-tracker-panel");
      await panel.locator("[data-role=folder]").selectOption("AI/landscapes");
      if (capture) await panel.screenshot({ path: path.join(root, "docs/assets", locale.startsWith("zh") ? "global-panel-zh.png" : "global-panel-en.png") });
      await panel.locator("[data-act=setup]").click();
      await page.locator(".ledger-setup select").nth(0).selectOption("1");
      await page.locator(".ledger-setup select").nth(1).selectOption("3");
      await page.locator(".ledger-setup button[type=submit]").click();
      await page.waitForFunction(() => document.querySelector(".ledger-setup output")?.textContent.includes("#1"));
      assert.deepEqual(await page.evaluate(() => window.previewApp.graph.extra.image_ledger), { source_node_id: "1", output_node_id: "3" });
      await page.keyboard.press("Escape");
      await panel.locator("[data-act=browse]").click();
      await page.waitForFunction(() => document.querySelectorAll(".ledger-image-card").length === 80);
      await page.locator(".ledger-image-preview").first().click();
      assert.match(await page.locator(".ledger-gallery-detail p").textContent(), /scene_001/);
      await page.keyboard.press("ArrowRight");
      assert.match(await page.locator(".ledger-gallery-detail p").textContent(), /scene_002/);
      if (capture) await page.locator("dialog").screenshot({ path: path.join(root, "docs/assets", locale.startsWith("zh") ? "gallery-zh.png" : "gallery-en.png") });
      await page.locator("nav button").nth(1).click();
      await page.waitForFunction(() => document.querySelector(".ledger-image-preview")?.getAttribute("aria-label").includes("scene_081"));
      await page.locator("input[type=search]").fill("scene_165");
      await page.waitForFunction(() => document.querySelectorAll(".ledger-image-card").length === 1);
      await page.keyboard.press("Escape");
      await panel.locator("[data-role=batch-limit]").fill("2");
      await panel.locator("[data-act=batch]").click();
      await page.waitForFunction(() => {
        const text = document.querySelector("[data-role=batch-status]")?.textContent;
        return text?.includes("Finished") || text?.includes("已完成");
      }, null, { timeout: 15000 });
      assert.equal(submissions.length, 2);
      assert.equal(new Set(submissions.map((p) => p.output["1"].inputs.image)).size, 2);
      assert.equal(submissions[0].output["2"].inputs.model, "original-model");
      assert.equal(submissions[0].workflow.nodes[0].widgets_values[0], submissions[0].output["1"].inputs.image);
      await panel.locator("[data-act=browse]").click();
      await page.waitForFunction(() => document.querySelectorAll(".ledger-image-card").length > 1);
      await page.locator(".ledger-image-card input").nth(0).check();
      await page.locator(".ledger-image-card input").nth(1).check();
      await page.locator(".ledger-toolbar button[data-primary]").click();
      await page.waitForFunction(() => !document.querySelector("dialog"));
      await panel.locator("[data-act=pause]").click();
      await page.waitForFunction(() => {
        const text = document.querySelector("[data-role=batch-status]")?.textContent;
        return (text?.includes("Paused") || text?.includes("已暂停")) && text.includes("1/2");
      });
      await page.evaluate(() => { window.previewApp.graph.extra.image_ledger = { source_node_id: "999", output_node_id: "999" }; });
      await panel.locator("[data-act=resume]").click();
      await page.waitForFunction(() => {
        const text = document.querySelector("[data-role=batch-status]")?.textContent;
        return (text?.includes("Finished") || text?.includes("已完成")) && text.includes("2/2");
      });
      assert.equal(submissions.length, 4);
      assert.equal(submissions[3].workflow.extra.image_ledger.source_node_id, "1", "resuming uses captured bindings after a graph switch");
      await page.evaluate(async () => {
        window.previewApp.graph.extra.image_ledger = { source_node_id: "1", output_node_id: "3" };
        window.previewApp.graph.extra.image_ledger_run = { token: "old-embedded-ticket" };
        await window.previewApi.queuePrompt(0, await window.previewApp.graphToPrompt());
      });
      assert.equal(submissions.length, 5);
      assert.notEqual(submissions[4].workflow.extra.image_ledger_run.token, "old-embedded-ticket", "manual Run replaces embedded tickets");
      await panel.locator("[data-act=history]").click();
      await page.waitForFunction(() => document.querySelectorAll(".ledger-history-row").length === 1);
      assert.match(await page.locator(".ledger-history-row").textContent(), /scene_001/);
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 390, height: 844 });
      await panel.locator("[data-act=browse]").click();
      await page.waitForFunction(() => document.querySelectorAll(".ledger-image-card").length > 0);
      assert.equal(await page.locator("dialog").evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true, "mobile dialog must not overflow horizontally");
      await page.keyboard.press("Escape");
      assert.deepEqual(errors, []);
      await context.close();
      console.log(`Browser integration passed: ${locale}, pagination, preview keys, bindings, category/selected batches, pause/resume, captured bindings, manual rerun, history, mobile layout.`);
    }
  } finally { await browser?.close(); await new Promise((resolve) => server.close(resolve)); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
