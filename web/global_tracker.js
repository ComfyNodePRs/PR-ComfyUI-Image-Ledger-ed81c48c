import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";
import { BatchRunner, chooseSource, sourceReachesOutput } from "./ledger_core.js";
import { element, dialog, gallery, history } from "./ledger_views.js";

const STYLE_ID = "image_ledger-global-tracker-style-v6";
const PANEL_ID = "image_ledger-global-tracker-panel";
const SETTING_ENABLED = "ImageLedger.GlobalTracker.Enabled";
const SETTING_MOVE = "ImageLedger.GlobalTracker.AutoMove";
const SETTING_HIDE = "ImageLedger.GlobalTracker.HideUsed";
const SETTING_LIBRARY = "ImageLedger.GlobalTracker.LibraryFolder";

let usedSet = new Set();
let lastStatus = null;
let lastSettings = null;
let lastPick = null;
let lastUsedPath = "";
let folderOptions = [];
const selectedImages = new Set();
let originalQueuePrompt = null;
let batchPreparing = false;
const videoWriterTypes = new Set(["SaveVideo", "VHS_VideoCombine"]);
const FOLDER_KEY = "image_ledger.global.pickFolder";
const COLLAPSED_KEY = "image_ledger.global.collapsed";
const IS_ZH = String(navigator.language || "").toLowerCase().startsWith("zh");
const t = (en, zh) => (IS_ZH ? zh : en);

function readLocal(key) {
  try {
    return localStorage.getItem(key) || "";
  } catch (_) {
    return "";
  }
}

function writeLocal(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (_) {
    /* storage unavailable; the panel still works for this session */
  }
}

function selectedFolder() {
  const panel = document.getElementById(PANEL_ID);
  const select = panel?.querySelector("select[data-role=folder]");
  return String(select?.value || readLocal(FOLDER_KEY)).trim();
}

function setSelectedFolder(folder) {
  if (!folder) return;
  writeLocal(FOLDER_KEY, folder);
  const panel = document.getElementById(PANEL_ID);
  const select = panel?.querySelector("select[data-role=folder]");
  if (select && [...select.options].some((opt) => opt.value === folder)) {
    select.value = folder;
  }
}

function ensureStyle() {
  for (const id of ["image_ledger-global-tracker-style", "image_ledger-global-tracker-style-v4", "image_ledger-global-tracker-style-v5"]) {
    document.getElementById(id)?.remove();
  }
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    #${PANEL_ID} {
      position: fixed;
      right: 16px;
      bottom: 16px;
      z-index: 1200;
      width: 360px;
      padding: 10px 12px 12px;
      border: 1px solid rgba(93, 197, 255, .42);
      border-radius: 10px;
      background: linear-gradient(145deg, rgba(12, 30, 46, .96), rgba(20, 21, 30, .96));
      color: #d9efff;
      font: 12px/1.45 system-ui, sans-serif;
      box-shadow: 0 8px 24px rgba(0,0,0,.35);
    }
    #${PANEL_ID} strong { color: #7ed4ff; font-size: 13px; }
    #${PANEL_ID} .image_ledger-global-row { margin: 6px 0 8px; color: #c5def0; }
    #${PANEL_ID} .image_ledger-global-btns { display: flex; flex-wrap: wrap; gap: 6px; }
    #${PANEL_ID} button {
      appearance: none;
      border: 1px solid rgba(126, 212, 255, .4);
      border-radius: 7px;
      background: rgba(20, 40, 60, .9);
      color: #cfe9ff;
      font: 600 12px/1.2 system-ui, sans-serif;
      padding: 7px 8px;
      cursor: pointer;
    }
    #${PANEL_ID} button:disabled { opacity: .55; cursor: wait; }
    #${PANEL_ID} button[data-primary="1"] {
      background: rgba(28, 120, 200, .95);
      border-color: rgba(160, 220, 255, .8);
      color: #fff;
    }
    #${PANEL_ID} button[data-warn="1"] {
      background: rgba(120, 50, 40, .95);
      border-color: rgba(255, 160, 120, .7);
      color: #ffe6d6;
    }
    #${PANEL_ID} button[data-rerun="1"] {
      background: rgba(140, 100, 28, .95);
      border-color: rgba(255, 210, 120, .8);
      color: #fff4d0;
    }
    #${PANEL_ID} .image_ledger-global-toast { margin-top: 8px; color: #71e4a7; }
    #${PANEL_ID} .image_ledger-global-toast[data-kind="error"] { color: #ff9b9b; }
    #${PANEL_ID} .image_ledger-global-close {
      position: absolute;
      top: 6px;
      right: 8px;
      border: none;
      background: transparent;
      color: #9cc7df;
      padding: 2px 6px;
    }
    #${PANEL_ID}[data-collapsed="1"] { width: auto; padding: 8px 40px 8px 12px; }
    #${PANEL_ID}[data-collapsed="1"] > :not(strong):not(.image_ledger-global-close) { display: none; }
    #${PANEL_ID} .image_ledger-preview-wrap {
      margin: 8px 0;
      min-height: 120px;
      max-height: 280px;
      border-radius: 8px;
      overflow: hidden;
      background: rgba(0,0,0,.35);
      border: 1px solid rgba(126, 212, 255, .25);
      display: none;
    }
    #${PANEL_ID} .image_ledger-preview-wrap[data-open="1"] { display: block; }
    #${PANEL_ID} .image_ledger-preview-wrap img {
      display: block;
      width: 100%;
      max-height: 280px;
      object-fit: contain;
      background: #111;
    }
    #${PANEL_ID} .image_ledger-preview-path {
      margin-top: 4px;
      color: #9cc7df;
      word-break: break-all;
      font-family: ui-monospace, Consolas, monospace;
      font-size: 11px;
    }
    #${PANEL_ID} .image_ledger-global-more {
      margin-top: 8px;
      opacity: .85;
    }
    #${PANEL_ID} .image_ledger-folder-row {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin: 8px 0;
    }
    #${PANEL_ID} .image_ledger-folder-row label {
      color: #9cc7df;
      font-size: 11px;
    }
    #${PANEL_ID} .image_ledger-folder-row select {
      width: 100%;
      border: 1px solid rgba(126, 212, 255, .4);
      border-radius: 7px;
      background: rgba(10, 16, 24, .95);
      color: #e8f6ff;
      font: 12px/1.3 system-ui, sans-serif;
      padding: 6px 8px;
    }
    #${PANEL_ID} { max-height: calc(100vh - 40px); overflow-y: auto; width: min(380px, calc(100vw - 32px)); }
    #${PANEL_ID}[data-collapsed="1"] .ledger-batch-controls { display: none; }
    #${PANEL_ID} .ledger-batch-controls { border-top: 1px solid #294258; margin-top: 10px; padding-top: 8px; }
    #${PANEL_ID} .ledger-batch-controls label { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 8px 0; }
    #${PANEL_ID} input, #${PANEL_ID} select { color: #e8f6ff; background: #101a24; border: 1px solid #36546b; border-radius: 6px; padding: 5px; }
    #${PANEL_ID} input[type=number] { width: 70px; }
    #${PANEL_ID} button:disabled, .image-ledger-dialog button:disabled { opacity: .45; cursor: default; }
    .image-ledger-dialog { color: #e5eff7; background: #0d1722; border: 1px solid #35516a; border-radius: 14px; padding: 0; width: min(1280px, 94vw); max-width: 94vw; height: min(900px, 92vh); max-height: 92vh; font: 14px/1.5 system-ui, sans-serif; }
    .image-ledger-dialog::backdrop { background: rgba(0,0,0,.65); }
    .image-ledger-dialog header { display: flex; align-items: center; justify-content: space-between; padding: 12px 20px; border-bottom: 1px solid #294258; }
    .image-ledger-dialog h2 { font-size: 18px; margin: 0; }
    .ledger-dialog-body { padding: 16px 20px; height: calc(100% - 64px); overflow-y: auto; box-sizing: border-box; }
    .image-ledger-dialog button, .image-ledger-dialog input, .image-ledger-dialog select { color: #e5eff7; background: #172b3c; border: 1px solid #38566e; border-radius: 7px; padding: 8px 10px; font: inherit; }
    .image-ledger-dialog button { cursor: pointer; }
    .image-ledger-dialog [data-primary="1"] { background: #126ab4; }
    .image-ledger-dialog button:focus-visible, .image-ledger-dialog input:focus-visible, .image-ledger-dialog select:focus-visible { outline: 2px solid #80caff; outline-offset: 2px; }
    .ledger-toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 14px; }
    .ledger-toolbar input[type=search] { flex: 1; min-width: 180px; }
    .ledger-toolbar span { color: #a4bfd3; }
    .ledger-gallery-layout { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 16px; }
    .ledger-gallery-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(145px, 1fr)); align-content: start; gap: 12px; }
    .ledger-image-card { border: 1px solid #294258; border-radius: 9px; overflow: hidden; background: #101e2b; }
    .ledger-image-card[data-active=true] { outline: 2px solid #80caff; }
    .image-ledger-dialog .ledger-image-preview { width: 100%; padding: 0; border: 0; border-radius: 0; }
    .ledger-image-preview img { display: block; width: 100%; height: 160px; object-fit: contain; background: #080e16; }
    .ledger-image-card label { display: flex; align-items: center; gap: 6px; padding: 8px; font-size: 12px; }
    .ledger-image-card span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ledger-gallery-detail { position: sticky; top: 0; align-self: start; }
    .ledger-gallery-detail img { width: 100%; max-height: 55vh; object-fit: contain; background: #080e16; border-radius: 8px; }
    .ledger-gallery-detail p { overflow-wrap: anywhere; }
    .ledger-history-list { display: grid; gap: 14px; }
    .ledger-history-row { display: grid; grid-template-columns: 120px minmax(0, 1fr); gap: 16px; border: 1px solid #294258; border-radius: 10px; padding: 14px; }
    .ledger-history-row > img { width: 120px; height: 120px; object-fit: contain; }
    .ledger-history-row > div { grid-column: 2; overflow-wrap: anywhere; }
    .ledger-history-row video { display: block; max-width: 100%; max-height: 260px; margin-bottom: 12px; }
    .ledger-history-row button { margin-right: 8px; }
    .ledger-setup { max-width: 680px; margin: 0 auto; }
    .ledger-setup label { display: grid; gap: 8px; margin: 18px 0; }
    .ledger-setup small { color: #a4bfd3; }
    .ledger-setup output { display: block; white-space: pre-wrap; padding: 12px; background: #101e2b; border-radius: 8px; margin-top: 14px; }
    @media (max-width: 760px) {
      .ledger-gallery-layout { grid-template-columns: 1fr; }
      .ledger-gallery-detail { position: static; order: -1; }
      .ledger-gallery-detail img { max-height: 200px; }
      .ledger-history-row { grid-template-columns: 70px minmax(0, 1fr); gap: 10px; }
      .ledger-history-row > img { width: 70px; height: 70px; }
    }
  `;
  document.head.appendChild(style);
}

async function fetchJson(url, options) {
  const response = await api.fetchApi(url, { cache: "no-store", ...options });
  const data = await response.json();
  if (!response.ok || data?.ok === false) {
    throw new Error(data?.error || `HTTP ${response.status}`);
  }
  return data;
}

function applyUsedList(used) {
  usedSet = new Set();
  for (const item of used || []) {
    const rel = String(item || "").replaceAll("\\", "/").replace(/^\/+|\/+$/g, "");
    if (!rel) continue;
    usedSet.add(rel);
  }
}

function isUsedName(value) {
  const rel = String(value || "").replaceAll("\\", "/").replace(/^\/+|\/+$/g, "");
  if (!rel) return false;
  if (usedSet.has(rel)) return true;
  return false;
}

function sourceLoaders() {
  const nodes = app.graph?._nodes || [];
  return nodes.filter((node) => {
    const type = node.comfyClass || node.type;
    if (type !== "LoadImage") return false;
    if (node.mode === 2 || node.mode === 4) return false;
    return true;
  });
}

const SKIP_TITLE_RE = /last-frame-image|last-frame|last frame|末帧|尾帧|end-frame|end frame|mask|遮罩/i;

function pickSourceNode() {
  return chooseSource(sourceLoaders(), workflowBindings().source_node_id);
}

function workflowBindings() {
  return app.graph?.extra?.image_ledger || {};
}

function saveBindings(binding) {
  if (!app.graph) return;
  app.graph.extra = app.graph.extra || {};
  app.graph.extra.image_ledger = { ...workflowBindings(), ...binding };
  app.graph.setDirtyCanvas?.(true, true);
}

function bindingsForPrompt(data, strict = true) {
  const binding = data.workflow?.extra?.image_ledger || workflowBindings();
  const nodes = (data.workflow?.nodes || []).map((node) => ({
    ...node, comfyClass: node.type, title: node.title || node.type,
  }));
  const source = chooseSource(nodes.length ? nodes : sourceLoaders(), binding.source_node_id);
  if (!source || !data.output?.[String(source.id)]) {
    if (strict) throw new Error(t("Choose a source node in Setup; this workflow is ambiguous or the node is inactive.", "请在「设置与检查」里指定源图节点；当前工作流有歧义或节点未启用。"));
    return null;
  }
  const writers = Object.entries(data.output).filter(([id, node]) =>
    videoWriterTypes.has(node.class_type) && sourceReachesOutput(data.output, source.id, id));
  const outputId = binding.output_node_id || (writers.length === 1 ? writers[0][0] : "");
  if (!outputId || !data.output[outputId] || !sourceReachesOutput(data.output, source.id, outputId)) {
    if (strict) throw new Error(t("Choose the final video writer in Setup and connect it to the source image.", "请在「设置与检查」里指定最终视频保存节点，并确保它连接到源图。"));
    return null;
  }
  return { source_node_id: String(source.id), output_node_id: String(outputId) };
}

function imageWidget(node) {
  return node?.widgets?.find((widget) => widget.name === "image") || null;
}

function currentImagePath() {
  const widget = imageWidget(pickSourceNode());
  return String(widget?.value || "").replace(/^\[(?:done|已跑)\]\s*/i, "").replaceAll("\\", "/");
}

function viewUrl(image) {
  const path = image?.selected || [image?.subfolder, image?.filename].filter(Boolean).join("/");
  return thumbUrl(path, 1280);
}

function thumbUrl(path, size = 360) {
  const params = new URLSearchParams({ path: path || "", size: String(size), v: "pad2" });
  const url = `/image_ledger/global/thumb?${params.toString()}`;
  return api?.apiURL ? api.apiURL(url) : url;
}

function itemFromPath(path) {
  const parts = String(path || "").replaceAll("\\", "/").split("/").filter(Boolean);
  return {
    path,
    name: parts[parts.length - 1] || "",
    image: {
      filename: parts[parts.length - 1] || "",
      subfolder: parts.slice(0, -1).join("/"),
      type: "input",
      selected: path,
    },
  };
}

function showPreview(pick) {
  const panel = document.getElementById(PANEL_ID);
  if (!panel) return;
  const wrap = panel.querySelector(".image_ledger-preview-wrap");
  const img = panel.querySelector(".image_ledger-preview-wrap img");
  const pathLine = panel.querySelector(".image_ledger-preview-path");
  if (!pick?.image) {
    wrap.dataset.open = "0";
    pathLine.textContent = "";
    return;
  }
  wrap.dataset.open = "1";
  img.src = thumbUrl(pick.selected || pick.image?.selected || "", 900);
  img.alt = pick.selected || "";
  const left = pick.remaining != null
    ? t(`, about ${pick.remaining} remaining`, `，本夹还剩约 ${pick.remaining} 张可换`)
    : "";
  pathLine.textContent = `${pick.selected || ""}${left}`;
}

function rememberUsedPath(item) {
  if (!item || typeof item !== "object") return;
  const next = String(item.moved_to || item.rel_path || "").trim();
  if (next) lastUsedPath = next.replaceAll("\\", "/");
}

async function refreshStatus() {
  const data = await fetchJson("/image_ledger/global/status");
  lastStatus = data.status || {};
  lastSettings = data.settings || lastSettings;
  applyUsedList(data.used || []);
  sourceLoaders().forEach(decorateLoadImageWidgets);
  if (!lastUsedPath && data.recent?.[0]) rememberUsedPath(data.recent[0]);
  renderPanel(data);
  if (lastPick) showPreview(lastPick);
  return data;
}

function toast(text, kind) {
  const panel = document.getElementById(PANEL_ID);
  if (!panel) return;
  let line = panel.querySelector(".image_ledger-global-toast");
  if (!line) {
    line = document.createElement("div");
    line.className = "image_ledger-global-toast";
    panel.appendChild(line);
  }
  line.dataset.kind = kind || "ok";
  line.textContent = text;
}

async function syncSettingsToBackend() {
  const enabled = app.ui.settings.getSettingValue(SETTING_ENABLED, true);
  const autoMove = app.ui.settings.getSettingValue(SETTING_MOVE, false);
  const hideUsed = app.ui.settings.getSettingValue(SETTING_HIDE, true);
  const library = String(app.ui.settings.getSettingValue(SETTING_LIBRARY, "AI") || "").trim() || "AI";
  await fetchJson("/image_ledger/global/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      enabled,
      auto_move: autoMove,
      hide_used_in_picker: hideUsed,
      library_folder: library,
    }),
  });
  const panel = document.getElementById(PANEL_ID);
  if (panel) panel.style.display = enabled ? "block" : "none";
}

async function relocateUsed() {
  const ok = window.confirm(t(
    "Move every tracked source image into its category's _used folder now? This moves files on disk even when \"Move source\" is off. You can undo only the latest record.",
    "现在把所有已记账的原图移动到各分类的 _used 文件夹吗？即使没开「移动原图」也会实际移动文件，撤回只能撤最近一条。",
  ));
  if (!ok) return;
  toast(t("Moving tracked sources into their _used folders…", "正在把已记账原图分到各分类自己的 _used …"));
  const data = await fetchJson("/image_ledger/global/relocate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  await refreshStatus();
  toast(t(
    `Moved ${data.moved}; skipped ${data.skipped}; missing ${data.missing}.`,
    `已移动 ${data.moved} 张到 _used，跳过 ${data.skipped}，没对上 ${data.missing}`,
  ));
}

async function scanHistory() {
  const move = !!app.ui.settings.getSettingValue(SETTING_MOVE, false);
  toast(t("Scanning existing videos…", "正在扫描已有成片并分类，视频多时可能要几分钟…"));
  const data = await fetchJson("/image_ledger/global/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ move }),
  });
  lastStatus = data.status || lastStatus;
  applyUsedList((await refreshStatus()).used);
  const relocated = data.relocated?.moved || 0;
  toast(move
    ? t(
      `Scan complete: ${data.scanned} videos, ${data.marked} marked, ${relocated} moved.`,
      `扫描完成：成片 ${data.scanned}，新标记 ${data.marked}，已分到 _used ${relocated} 张`,
    )
    : t(
      `Scan complete: ${data.scanned} videos, ${data.marked} marked. Sources were left in place.`,
      `扫描完成：成片 ${data.scanned}，新标记 ${data.marked}。原图仍留在原处。`,
    ));
}

async function undoLast() {
  const data = await fetchJson("/image_ledger/global/undo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  await refreshStatus();
  toast(data.restored
    ? t(`Restored: ${data.restored}`, `已撤回：${data.restored}`)
    : t("Undid the latest record.", "已撤回上一张记录"));
}

async function randomPick(skipCurrent = true) {
  const folder = selectedFolder();
  const current = currentImagePath() || lastPick?.selected || "";
  if (!folder && !current) {
    throw new Error(t("Select a category folder first.", "请先选择分类文件夹。"));
  }
  const response = await api.fetchApi("/image_ledger/global/random_pick", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      path: current,
      folder,
      skip_current: skipCurrent,
    }),
  });
  const data = await response.json();
  if (data.folders) fillFolderSelect(data.folders, data.folder || folder);
  if (!response.ok || data?.ok === false) {
    throw new Error(data?.error || `HTTP ${response.status}`);
  }
  if (data.folder) setSelectedFolder(data.folder);
  lastPick = data;
  showPreview(data);
  toast(data.message || t(`Selected ${data.selected}`, `抽到 ${data.selected}`));
  return data;
}

function pickFromList(item) {
  const parsed = itemFromPath(item.path);
  lastPick = {
    selected: parsed.path,
    folder: selectedFolder(),
    image: parsed.image,
  };
  showPreview(lastPick);
  toast(t(`Selected ${item.path}. Run it when ready.`, `已指定 ${item.path}，点「用这张跑」`));
}

async function openGallery() {
  const folder = selectedFolder();
  if (!folder) throw new Error(t("Select a category first.", "请先选择分类。"));
  return gallery({ folder, t, fetchJson, thumbUrl, selected: selectedImages,
    onPick: pickFromList, onRun: runImage, onBatch: startBatch });
}

async function openHistory() {
  return history({ t, fetchJson, thumbUrl,
    videoUrl: (path) => api.apiURL(`/image_ledger/global/video?${new URLSearchParams({ path })}`),
    onRun: runImage,
    onReset: async (sha256) => {
      await fetchJson("/image_ledger/global/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sha256 }) });
      await refreshStatus();
      toast(t("Completed status cleared. Archived files stay in their current folder; use Rerun from history.", "完成标记已清除。已归档文件仍在原目录，可从历史记录重跑。"));
    },
  });
}

async function openSetup() {
  const { body } = dialog(t("Set up Image Ledger", "设置原图台账"), t);
  const form = element("form", "", { className: "ledger-setup" });
  const libraryLabel = element("label", t("1. Source library (relative to ComfyUI/input)", "1. 原图库（相对于 ComfyUI/input）"));
  const library = element("input", "", { type: "text", required: "", placeholder: "AI", "aria-label": t("Library folder", "图库目录") });
  library.value = app.ui.settings.getSettingValue(SETTING_LIBRARY, "AI");
  libraryLabel.append(library, element("small", t("Images can be directly in this folder or grouped in subfolders. A directory link here can point to another drive.", "图片可以直接放在此目录，也可以用子目录分类。跨磁盘图库可通过 input 下的目录链接接入。")));
  const sourceLabel = element("label", t("2. Source LoadImage node", "2. 源图 LoadImage 节点"));
  const source = element("select", "", { "aria-label": t("Source node", "源图节点") });
  source.append(element("option", t("Auto (only when unambiguous)", "自动（仅在没有歧义时）"), { value: "" }));
  for (const node of sourceLoaders().filter((node) => !SKIP_TITLE_RE.test(node.title || ""))) {
    source.append(element("option", `#${node.id} · ${node.title || "LoadImage"}`, { value: node.id }));
  }
  source.value = workflowBindings().source_node_id || "";
  sourceLabel.append(source);
  const outputLabel = element("label", t("3. Final video writer", "3. 最终视频保存节点"));
  const output = element("select", "", { "aria-label": t("Final video writer", "最终视频保存节点") });
  output.append(element("option", t("Auto (one connected video writer)", "自动（唯一且已连接的视频保存节点）"), { value: "" }));
  for (const node of app.graph?._nodes || []) {
    if (videoWriterTypes.has(node.comfyClass || node.type) && ![2, 4].includes(node.mode)) {
      output.append(element("option", `#${node.id} · ${node.title || node.type}`, { value: node.id }));
    }
  }
  output.value = workflowBindings().output_node_id || "";
  outputLabel.append(output, element("small", t("Bindings belong to this workflow and are saved with its JSON.", "节点绑定属于当前工作流，会随工作流 JSON 保存。")));
  const save = element("button", t("Save & check", "保存并检查"), { type: "submit", "data-primary": "1" });
  const result = element("output", t("After saving, choose a category and run one image before starting a batch.", "保存后选择分类，先运行一张，再开始批量任务。"), { "aria-live": "polite" });
  form.append(libraryLabel, sourceLabel, outputLabel, save, result);
  body.append(form);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    save.disabled = true;
    try {
      const value = library.value.trim().replaceAll("\\", "/");
      if (!value || value.startsWith("/") || value.includes(":") || value.split("/").includes("..")) {
        throw new Error(t("Use an input-relative folder, for example AI or Pictures/AI.", "请输入 input 下的相对目录，例如 AI 或 Pictures/AI。"));
      }
      saveBindings({ source_node_id: source.value, output_node_id: output.value });
      await app.ui.settings.setSettingValue(SETTING_LIBRARY, value);
      await syncSettingsToBackend();
      const status = await refreshStatus();
      const prompt = await snapshotPrompt();
      const binding = prompt.workflow.extra.image_ledger;
      const total = (status.folders || []).reduce((sum, folder) => sum + Number(folder.pending), 0);
      result.textContent = t(`Saved. Source #${binding.source_node_id} → video writer #${binding.output_node_id}. ${total} pending selections across ${status.folders.length} categories.`, `已保存。源图 #${binding.source_node_id} → 视频保存 #${binding.output_node_id}。${status.folders.length} 个分类共 ${total} 个待处理选项。`);
      if (!status.folders.length) result.textContent += t("\nNo images found. Put images in the chosen folder and refresh.", "\n尚未发现图片，请在所选目录放入图片后刷新。");
    } catch (error) { result.textContent = String(error.message || error); }
    finally { save.disabled = false; }
  });
}

function fillFolderSelect(folders, preferred) {
  folderOptions = folders || [];
  const panel = document.getElementById(PANEL_ID);
  const select = panel?.querySelector("select[data-role=folder]");
  if (!select) return;
  const want = preferred || readLocal(FOLDER_KEY);
  select.innerHTML = "";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = t("Select a category folder…", "选择分类文件夹…");
  select.appendChild(placeholder);
  for (const item of folderOptions) {
    const option = document.createElement("option");
    option.value = item.path;
    const name = item.root ? t("Library root", "图库根目录") : item.name;
    option.textContent = t(`${name} (${item.pending} pending)`, `${name}（${item.pending} 张待抽）`);
    select.appendChild(option);
  }
  if (want && [...select.options].some((opt) => opt.value === want)) {
    select.value = want;
  }
  renderStats(panel);
}

async function applyPickedToLoader(path) {
  const node = pickSourceNode();
  const widget = imageWidget(node);
  if (!node || !widget) {
    throw new Error(t("No source LoadImage node was found in this workflow.", "当前工作流没有找到源图 LoadImage 节点。"));
  }
  const values = Array.isArray(widget.options?.values) ? widget.options.values : [];
  if (!values.includes(path)) {
    widget.options = widget.options || {};
    widget.options.values = [path, ...values];
  }
  widget.value = path;
  if (typeof widget.callback === "function") widget.callback(path);
  node.setDirtyCanvas?.(true, true);
  app.graph?.setDirtyCanvas?.(true, true);
}

async function snapshotPrompt() {
  if (typeof app.graphToPrompt !== "function") throw new Error(t("This ComfyUI frontend cannot serialize the workflow.", "当前 ComfyUI 前端无法导出工作流，请更新前端。"));
  const data = structuredClone(await app.graphToPrompt());
  const binding = bindingsForPrompt(data);
  data.workflow.extra = { ...data.workflow.extra, image_ledger: binding };
  delete data.workflow.extra.image_ledger_run;
  return data;
}

async function submitImage(path, data, allowDone = false) {
  if (!app.ui.settings.getSettingValue(SETTING_ENABLED, true)) throw new Error(t("Enable Image Ledger before queueing from this panel.", "请先启用原图台账，再从面板排队。"));
  const binding = bindingsForPrompt(data);
  const staged = await fetchJson("/image_ledger/global/stage", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path, reserve: true, allow_done: allowDone, ...binding }),
  });
  const run = staged.run;
  data.output[binding.source_node_id].inputs.image = staged.load_name;
  const serialized = data.workflow.nodes?.find((node) => String(node.id) === binding.source_node_id);
  if (serialized?.widgets_values) serialized.widgets_values[0] = staged.load_name;
  data.workflow.extra = { ...data.workflow.extra, image_ledger: binding,
    image_ledger_run: { ...binding, token: run.token } };
  try {
    const result = await originalQueuePrompt.call(api, 0, data);
    if (!result?.prompt_id) throw new Error(t("ComfyUI rejected this prompt.", "ComfyUI 未接受本次排队。"));
    // Submission is accepted even if the following status update loses its connection.
    await fetchJson(`/image_ledger/global/run/${run.token}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "bind", prompt_id: result.prompt_id }),
    }).catch(() => {});
    return { ...run, prompt_id: result.prompt_id };
  } catch (error) {
    // The server checks the actual queue before releasing an uncertain submission.
    let released = false;
    await fetchJson(`/image_ledger/global/run/${run.token}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "release" }),
    }).then(() => { released = true; }).catch(() => {});
    if (!released) {
      const current = await fetchJson(`/image_ledger/global/run/${run.token}`).catch(() => null);
      if (current?.run?.prompt_id && current.run.state !== "failed") return current.run;
      error.reservation = run;
    }
    throw error;
  }
}

function installQueueTracking() {
  if (originalQueuePrompt) return;
  originalQueuePrompt = api.queuePrompt;
  api.queuePrompt = async function (number, data, ...options) {
    if (data.workflow?.extra?.image_ledger_run) {
      data = { ...data, workflow: { ...data.workflow, extra: { ...data.workflow.extra } } };
      delete data.workflow.extra.image_ledger_run; // A ticket embedded in an old video is never reusable.
    }
    if (!app.ui.settings.getSettingValue(SETTING_ENABLED, true) ||
        Object.values(data.output || {}).some((node) => String(node.class_type).startsWith("ImageLedger_"))) {
      return originalQueuePrompt.call(this, number, data, ...options);
    }
    const binding = bindingsForPrompt(data, false);
    if (!binding || options[0]?.partialExecutionTargets?.length) return originalQueuePrompt.call(this, number, data, ...options);
    const path = data.output[binding.source_node_id]?.inputs?.image;
    if (!path) return originalQueuePrompt.call(this, number, data, ...options);
    // Keep manual Run behavior (including intentional reruns), while reserving its source.
    const staged = await fetchJson("/image_ledger/global/stage", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path, reserve: true, allow_done: true, ...binding }),
    });
    const prompt = structuredClone(data);
    prompt.workflow.extra = { ...prompt.workflow.extra, image_ledger: binding,
      image_ledger_run: { ...binding, token: staged.run.token } };
    try {
      const result = await originalQueuePrompt.call(this, number, prompt, ...options);
      if (!result?.prompt_id) throw new Error("ComfyUI did not accept the prompt.");
      await fetchJson(`/image_ledger/global/run/${staged.run.token}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "bind", prompt_id: result.prompt_id }),
      }).catch(() => {});
      return result;
    } catch (error) {
      await fetchJson(`/image_ledger/global/run/${staged.run.token}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "release" }),
      }).catch(() => {});
      throw error;
    }
  };
}

const batchRunner = new BatchRunner({
  submit: (path, data) => submitImage(path, data),
  poll: async (token) => (await fetchJson(`/image_ledger/global/run/${token}`)).run,
  onUpdate: () => renderBatch(),
});

function renderBatch() {
  const panel = document.getElementById(PANEL_ID);
  const line = panel?.querySelector("[data-role=batch-status]");
  if (!line) return;
  const states = { idle: t("Ready", "就绪"), running: t("Running", "运行中"), paused: t("Paused", "已暂停"),
    stopping: t("Stopping after current run", "本张结束后停止"), stopped: t("Stopped", "已停止"),
    done: t("Finished", "已完成"), failed: t("Stopped on error", "遇错停止") };
  line.textContent = `${states[batchRunner.state]} · ${batchRunner.completed}/${batchRunner.paths.length} ${t("completed", "成功")} · ${batchRunner.failed} ${t("failed", "失败")}${batchRunner.error ? ` · ${batchRunner.error}` : ""}`;
  const active = batchPreparing || ["running", "paused", "stopping"].includes(batchRunner.state) || !!batchRunner.current;
  for (const name of ["batch", "run", "rerun", "poor", "relocate", "undo", "scan", "setup"]) {
    const button = panel.querySelector(`[data-act=${name}]`);
    if (button) button.disabled = active;
  }
  panel.querySelector("[data-act=pause]").disabled = batchRunner.state !== "running";
  panel.querySelector("[data-act=resume]").disabled = batchRunner.state !== "paused";
  panel.querySelector("[data-act=stop]").disabled = !active;
}

async function startBatch(paths = null) {
  if (batchPreparing) throw new Error(t("Preparing the batch…", "正在准备批次…"));
  batchPreparing = true;
  renderBatch();
  try { await prepareBatch(paths); }
  finally { batchPreparing = false; renderBatch(); }
}

async function prepareBatch(paths = null) {
  if (!app.ui.settings.getSettingValue(SETTING_ENABLED, true)) throw new Error(t("Enable Image Ledger before running a batch.", "请先启用原图台账。"));
  if (batchRunner.current || batchRunner.pumping || batchRunner.state === "paused") throw new Error(t("Stop or finish the current batch first.", "请先停止或完成当前批次。"));
  const template = await snapshotPrompt();
  if (!paths) {
    const folder = selectedFolder();
    if (!folder) throw new Error(t("Select a category first.", "请先选择分类。"));
    paths = [];
    const max = Number(document.querySelector(`#${PANEL_ID} [data-role=batch-limit]`).value);
    if (!Number.isInteger(max) || max < 0 || max > 100000) throw new Error(t("Image limit must be an integer from 0 to 100000.", "张数限制必须是 0 到 100000 的整数。"));
    const plan = await fetchJson("/image_ledger/global/batch_plan", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ folder, limit: max }),
    });
    paths = plan.paths;
  }
  if (!paths.length) throw new Error(t("No pending images to run.", "没有可运行的待处理图片。"));
  const policy = document.querySelector(`#${PANEL_ID} [data-role=batch-policy]`).value;
  void batchRunner.start(paths, template, policy).catch((error) => toast(String(error.message || error), "error"));
  toast(t(`Batch started: ${paths.length} images. Keep this browser tab open.`, `批次已启动：${paths.length} 张。请保持此浏览器页面打开。`));
}

async function runImage(path, allowDone = false) {
  if (batchRunner.current || batchRunner.pumping || batchRunner.state === "paused") throw new Error(t("Stop or finish the batch before running another image.", "请先停止或完成当前批次，再单独运行图片。"));
  await applyPickedToLoader(path);
  const run = await submitImage(path, await snapshotPrompt(), allowDone);
  toast(t(`Queued ${path}`, `已排队：${path}`));
  return run;
}

async function runPicked() {
  const path = lastPick?.selected || currentImagePath();
  if (!path) throw new Error(t("Select an image first.", "请先选一张图片。"));
  return runImage(path);
}

async function rerunLast() {
  const staged = await fetchJson("/image_ledger/global/rerun_last", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: lastUsedPath || "" }),
  });
  lastUsedPath = staged.load_name || staged.source;
  return runImage(lastUsedPath, true);
}

async function markPoor() {
  const path = lastPick?.selected || currentImagePath();
  const data = await fetchJson("/image_ledger/global/mark_poor", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path }),
  });
  await refreshStatus();
  toast(data.message || t(`Moved to rejected: ${data.moved_to}`, `已标为效果不佳：${data.moved_to}`));
}

function renderPanel(data) {
  ensureStyle();
  let panel = document.getElementById(PANEL_ID);
  if (panel && !panel.querySelector("[data-role=toggle]")) {
    panel.remove();
    panel = null;
  }
  if (!panel) {
    panel = document.createElement("div");
    panel.id = PANEL_ID;
    panel.innerHTML = `
      <button class="image_ledger-global-close" data-role="toggle"></button>
      <strong>${t("Global Image Ledger", "全局原图台账")}</strong>
      <div class="image_ledger-global-row" data-role="stats">${t("Loading…", "加载中…")}</div>
      <div class="image_ledger-folder-row">
        <label>${t("Category (gallery and random pick exclude _used)", "分类（浏览大图 / 随机抽都只在这个夹，排除 _used）")}</label>
        <select data-role="folder"></select>
      </div>
      <div class="image_ledger-global-btns">
        <button data-act="setup">${t("Setup & check", "设置与检查")}</button>
        <button data-act="history">${t("Source & video history", "原图与成片记录")}</button>
        <button data-act="refresh">${t("Refresh", "刷新图库")}</button>
      </div>
      <div class="image_ledger-global-btns">
        <button data-act="browse" data-primary="1">${t("Open gallery", "浏览大图选图")}</button>
        <button data-act="pick">${t("Random pick", "随机抽一张")}</button>
        <button data-act="skip">${t("Another", "换一张")}</button>
        <button data-act="run" data-primary="1">${t("Run this", "用这张跑")}</button>
        <button data-act="rerun" data-rerun="1">${t("Rerun last", "重跑上一张")}</button>
        <button data-act="poor" data-warn="1">${t("Reject", "效果不佳")}</button>
      </div>
      <div class="image_ledger-preview-wrap">
        <img alt="${t("Preview", "预览")}">
      </div>
      <div class="image_ledger-preview-path"></div>
      <details class="ledger-batch-controls" open>
        <summary>${t("Batch processing", "批量运行")}</summary>
        <label>${t("Image limit (0 = all pending)", "张数限制（0 = 全部待处理）")}
          <input data-role="batch-limit" type="number" min="0" max="100000" value="10">
        </label>
        <label>${t("On failure", "遇到失败")}
          <select data-role="batch-policy">
            <option value="stop">${t("Stop", "停止批次")}</option>
            <option value="skip">${t("Skip and continue", "跳过并继续")}</option>
          </select>
        </label>
        <div class="image_ledger-global-btns">
          <button data-act="batch" data-primary="1">${t("Run category", "运行本分类")}</button>
          <button data-act="pause">${t("Pause", "暂停")}</button>
          <button data-act="resume">${t("Resume", "继续")}</button>
          <button data-act="stop">${t("Stop after current", "本张后停止")}</button>
        </div>
        <p data-role="batch-status" aria-live="polite"></p>
        <small>${t("Runs the workflow captured at start. Keep this tab open.", "使用启动时的工作流。请保持此页面打开。")}</small>
      </details>
      <div class="image_ledger-global-btns image_ledger-global-more">
        <button data-act="relocate">${t("Move tracked to _used", "立刻分到 _used")}</button>
        <button data-act="scan">${t("Scan existing videos", "补扫成片")}</button>
        <button data-act="undo">${t("Undo latest", "撤回上一张")}</button>
      </div>
      <div class="image_ledger-global-toast"></div>
    `;
    document.body.appendChild(panel);
    setCollapsed(panel, readLocal(COLLAPSED_KEY) === "1");
    panel.querySelector("[data-role=toggle]").addEventListener("click", () => {
      const collapsed = panel.dataset.collapsed !== "1";
      setCollapsed(panel, collapsed);
      writeLocal(COLLAPSED_KEY, collapsed ? "1" : "0");
    });
    panel.querySelector("select[data-role=folder]").addEventListener("change", (event) => {
      setSelectedFolder(event.target.value);
      lastPick = null;
      selectedImages.clear();
      showPreview(null);
      renderStats(panel);
      toast(event.target.value
        ? t(`Category set to ${event.target.value}.`, `已锁定 ${event.target.value}，点「浏览大图选图」`)
        : t("Select a category.", "请选定分类"));
    });
    panel.addEventListener("click", async (event) => {
      const button = event.target.closest("button[data-act]");
      if (!button) return;
      button.disabled = true;
      try {
        if (button.dataset.act === "browse") await openGallery();
        if (button.dataset.act === "setup") await openSetup();
        if (button.dataset.act === "history") await openHistory();
        if (button.dataset.act === "refresh") await refreshStatus();
        if (button.dataset.act === "batch") await startBatch();
        if (button.dataset.act === "pause") batchRunner.pause();
        if (button.dataset.act === "resume") void batchRunner.resume();
        if (button.dataset.act === "stop") batchRunner.stop();
        if (button.dataset.act === "pick") await randomPick(true);
        if (button.dataset.act === "skip") await randomPick(true);
        if (button.dataset.act === "run") await runPicked();
        if (button.dataset.act === "rerun") await rerunLast();
        if (button.dataset.act === "poor") await markPoor();
        if (button.dataset.act === "relocate") await relocateUsed();
        if (button.dataset.act === "scan") await scanHistory();
        if (button.dataset.act === "undo") await undoLast();
      } catch (error) {
        toast(String(error.message || error), "error");
      } finally {
        button.disabled = false;
        renderBatch();
      }
    });
  }
  const enabled = app.ui.settings.getSettingValue(SETTING_ENABLED, true);
  panel.style.display = enabled ? "block" : "none";
  if (data?.folders) fillFolderSelect(data.folders, selectedFolder());
  renderStats(panel);
  renderBatch();
}

function setCollapsed(panel, collapsed) {
  panel.dataset.collapsed = collapsed ? "1" : "0";
  const toggle = panel.querySelector("[data-role=toggle]");
  toggle.textContent = collapsed ? "+" : "–";
  toggle.title = collapsed ? t("Expand", "展开") : t("Collapse", "收起");
}

function renderStats(panel) {
  const line = panel?.querySelector("[data-role=stats]");
  if (!line) return;
  const done = Number(lastStatus?.done || 0);
  const folder = folderOptions.find((item) => item.path === selectedFolder());
  if (folder) {
    line.textContent = t(
      `${done} completed in total · ${folder.pending} pending in ${folder.name}`,
      `累计已跑 ${done} 张 · ${folder.name} 还剩 ${folder.pending} 张`,
    );
  } else if (!folderOptions.length) {
    const library = String(lastSettings?.library_folder || "AI");
    line.textContent = t(
      `${done} completed. No category folders found under input/${library}. Add folders there or change the library in Settings → Image Ledger.`,
      `已跑 ${done} 张。input/${library} 下还没有分类文件夹。请在那里建分类文件夹，或到 设置 → Image Ledger 修改图库目录。`,
    );
  } else {
    line.textContent = t(
      `${done} completed. Select a category, then open the gallery or pick randomly.`,
      `已跑 ${done} 张。先选定分类，再点「浏览大图选图」看图挑选。`,
    );
  }
}

function decorateLoadImageWidgets(node) {
  if (!node?.widgets) return;
  const hide = app.ui.settings.getSettingValue(SETTING_HIDE, true);
  const donePrefix = /^\[(?:done|已跑)\]\s*/i;
  for (const widget of node.widgets) {
    if (!widget || widget.name !== "image" || !Array.isArray(widget.options?.values)) continue;
    const raw = [...new Set([...(widget._imageLedgerAllValues || []), ...widget.options.values]
      .map((value) => String(value).replace(donePrefix, "")))];
    widget._imageLedgerAllValues = raw;
    const current = String(widget.value || "").replace(donePrefix, "").replaceAll("\\", "/");
    const next = [];
    for (const value of raw) {
      const text = String(value);
      const clean = text.replace(donePrefix, "");
      const used = isUsedName(clean);
      const isCurrent = clean.replaceAll("\\", "/") === current;
      if (used && hide && !isCurrent) continue;
      next.push(clean);
    }
    if (current && !next.some((value) => String(value).replace(donePrefix, "").replaceAll("\\", "/") === current)) {
      next.unshift(current);
    }
    widget.options.values = next;
    if (typeof widget.value === "string" && isUsedName(widget.value.replace(donePrefix, ""))) {
      if (current && next.some((value) => String(value).replace(donePrefix, "").replaceAll("\\", "/") === current)) {
        widget.value = current;
      } else if (hide && next.length) widget.value = next[0];
    }
  }
}

app.registerExtension({
  name: "ImageLedger.GlobalImageTracker",
  settings: [
    {
      id: SETTING_ENABLED,
      name: t("Enable Global Image Ledger", "启用全局原图台账"),
      type: "boolean",
      defaultValue: true,
      category: ["Image Ledger", "Global tracking", "Enabled"],
      tooltip: t("Track source images after a workflow saves a video.", "任意图生视频工作流成片成功后，自动记录用过的原图，不用改每个工作流。"),
      onChange: () => { syncSettingsToBackend().catch(() => {}); },
    },
    {
      id: SETTING_LIBRARY,
      name: t("Source library folder (under ComfyUI/input)", "原图图库目录（位于 ComfyUI/input 下）"),
      type: "text",
      defaultValue: "AI",
      category: ["Image Ledger", "Global tracking", "Library folder"],
      tooltip: t(
        "Each subfolder is one category. AI means ComfyUI/input/AI. A directory link placed here can point to another drive.",
        "每个子文件夹是一个分类。AI 表示 ComfyUI/input/AI。这里可以放一个目录链接，指向其他磁盘上的图库。",
      ),
      onChange: () => {
        syncSettingsToBackend()
          .then(() => (document.getElementById(PANEL_ID) ? refreshStatus() : null))
          .catch(() => {});
      },
    },
    {
      id: SETTING_MOVE,
      name: t("Move source to _used after success", "成片后把原图移到 _used 文件夹"),
      type: "boolean",
      defaultValue: false,
      category: ["Image Ledger", "Global tracking", "Move source"],
      tooltip: t("Opt-in file move: input/AI/portraits/1.png → input/AI/portraits/_used/1.png. When off, completed images stay in place and are still excluded from the gallery and random pick.", "选择性移动文件：input/AI/角色/1.png → input/AI/角色/_used/1.png。关闭时原图留在原处，但浏览和随机抽仍会排除已跑过的图。"),
      onChange: () => { syncSettingsToBackend().catch(() => {}); },
    },
    {
      id: SETTING_HIDE,
      name: t("Hide completed images in LoadImage", "在 LoadImage 列表里隐藏已跑原图"),
      type: "boolean",
      defaultValue: true,
      category: ["Image Ledger", "Global tracking", "Hide completed"],
      tooltip: t("When disabled, completed entries remain available for intentional reruns.", "关闭后，已完成条目仍可选择，用于主动重跑。"),
    },
  ],
  commands: [
    {
      id: "image_ledger.global.scan",
      label: t("Image Ledger: scan existing videos", "扫描已有成片到原图台账"),
      function: () => scanHistory().catch((error) => toast(String(error.message || error), "error")),
    },
    {
      id: "image_ledger.global.undo",
      label: t("Image Ledger: undo latest", "撤回上一张已跑原图"),
      function: () => undoLast().catch((error) => toast(String(error.message || error), "error")),
    },
    {
      id: "image_ledger.global.rerun",
      label: t("Image Ledger: rerun last image", "重跑上一张已跑原图"),
      function: () => rerunLast().catch((error) => toast(String(error.message || error), "error")),
    },
    {
      id: "image_ledger.global.pick",
      label: t("Image Ledger: random pick", "从当前文件夹随机抽一张原图"),
      function: () => randomPick(true).catch((error) => toast(String(error.message || error), "error")),
    },
    {
      id: "image_ledger.global.poor",
      label: t("Image Ledger: reject current image", "标记上一张为效果不佳"),
      function: () => markPoor().catch((error) => toast(String(error.message || error), "error")),
    },
  ],
  async setup() {
    ensureStyle();
    installQueueTracking();
    window.addEventListener("beforeunload", (event) => {
      if (batchPreparing || batchRunner.current || ["running", "paused", "stopping"].includes(batchRunner.state)) {
        event.preventDefault();
        event.returnValue = "";
      }
    });
    try {
      await syncSettingsToBackend();
      await refreshStatus();
    } catch (error) {
      renderPanel({});
      toast(t(`Image Ledger API unavailable: ${error.message || error}`, `台账接口不可用：${error.message || error}`), "error");
    }
    api.addEventListener("image_ledger_global_used", async (event) => {
      const payload = event.detail || {};
      const marked = payload.marked || [];
      if (marked[0]) rememberUsedPath(marked[0]);
      const names = marked.map((item) => item.rel_path).filter(Boolean);
      try {
        await refreshStatus();
      } catch (_) {
        /* keep previous */
      }
      if (names.length) {
        const moved = marked.some((item) => item.moved);
        toast(t(
          `Tracked: ${names.join(", ")}${moved ? "; moved to _used" : ""}`,
          `已记录：${names.join("、")}${moved ? "，并已移到 _used" : ""}`,
        ));
      }
    });
  },
  nodeCreated(node) {
    const name = node?.comfyClass || node?.type;
    if (name === "LoadImage" || name === "LoadImageMask") {
      decorateLoadImageWidgets(node);
    }
  },
  beforeRegisterNodeDef(_nodeType, nodeData) {
    if (nodeData.output_node && /video|gif/i.test(`${nodeData.name} ${nodeData.display_name || ""}`)) {
      videoWriterTypes.add(nodeData.name);
    }
  },
});
