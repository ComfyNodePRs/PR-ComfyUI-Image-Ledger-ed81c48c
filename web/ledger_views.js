// Accessible, paged dialogs. All filenames and metadata are rendered as text.
export function element(tag, text = "", attrs = {}) {
  const el = document.createElement(tag);
  el.textContent = text;
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "className") el.className = value;
    else el.setAttribute(key, String(value));
  }
  return el;
}

export function dialog(title, t) {
  const previousFocus = document.activeElement;
  const box = element("dialog", "", { className: "image-ledger-dialog", "aria-label": title });
  const heading = element("header");
  const close = element("button", t("Close", "关闭"), { type: "button" });
  close.addEventListener("click", () => box.close());
  heading.append(element("h2", title), close);
  const body = element("div", "", { className: "ledger-dialog-body" });
  box.append(heading, body);
  document.body.append(box);
  box.addEventListener("close", () => { box.remove(); previousFocus?.focus?.(); }, { once: true });
  box.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      box.close();
    }
  }, true);
  box.showModal();
  return { box, body };
}

export async function gallery({ folder, t, fetchJson, thumbUrl, selected, onPick, onRun, onBatch }) {
  const { box, body } = dialog(t(`Source gallery · ${folder}`, `原图库 · ${folder}`), t);
  const toolbar = element("div", "", { className: "ledger-toolbar" });
  const search = element("input", "", { type: "search", placeholder: t("Search filename or path", "搜索文件名或路径"), "aria-label": t("Search images", "搜索图片") });
  const sort = element("select", "", { "aria-label": t("Sort images", "图片排序") });
  for (const [value, label] of [["name", t("Name ↑", "文件名 ↑")], ["name_desc", t("Name ↓", "文件名 ↓")], ["newest", t("Newest first", "最新优先")], ["oldest", t("Oldest first", "最早优先")]]) {
    sort.append(element("option", label, { value }));
  }
  const selectPage = element("button", t("Select page", "选中本页"));
  const clear = element("button", t("Clear selection", "清空选择"));
  const batch = element("button", "", { "data-primary": "1" });
  const count = element("span", "", { "aria-live": "polite" });
  toolbar.append(search, sort, selectPage, clear, batch, count);
  const content = element("div", "", { className: "ledger-gallery-layout" });
  const grid = element("div", "", { className: "ledger-gallery-grid" });
  const detail = element("aside", "", { className: "ledger-gallery-detail" });
  const preview = element("img", "", { alt: t("Selected source preview", "所选原图预览") });
  const path = element("p");
  const run = element("button", t("Run this image", "用这张跑"), { disabled: "", "data-primary": "1" });
  detail.append(preview, path, run);
  content.append(grid, detail);
  const pages = element("nav", "", { className: "ledger-toolbar", "aria-label": t("Gallery pages", "图库分页") });
  const prev = element("button", t("Previous page", "上一页"));
  const next = element("button", t("Next page", "下一页"));
  pages.append(prev, next);
  body.append(toolbar, content, pages);
  let offset = 0, items = [], active = -1, generation = 0, timer;
  const limit = 80;
  const updateSelection = () => {
    batch.textContent = t(`Run selected (${selected.size})`, `运行选中 (${selected.size})`);
    batch.disabled = selected.size === 0;
    grid.querySelectorAll("input[type=checkbox]").forEach((el) => { el.checked = selected.has(el.value); });
  };
  const pick = (index) => {
    if (!items[index]) return;
    active = index;
    const item = items[index];
    preview.src = thumbUrl(item.path, 1280);
    path.textContent = item.path;
    run.disabled = false;
    onPick(item);
    grid.querySelectorAll(".ledger-image-card").forEach((card, i) => { card.dataset.active = String(i === active); });
  };
  const load = async () => {
    const request = ++generation;
    count.textContent = t("Loading…", "加载中…");
    try {
      const params = new URLSearchParams({ folder, q: search.value.trim(), sort: sort.value, offset: String(offset), limit: String(limit) });
      const data = await fetchJson(`/image_ledger/global/list_folder?${params}`);
      if (request !== generation || !box.isConnected) return;
      items = data.items || [];
      active = -1;
      preview.removeAttribute("src");
      path.textContent = t("Choose a thumbnail. Arrow keys browse previews.", "点缩略图预览；方向键切换图片。");
      run.disabled = true;
      grid.replaceChildren();
      count.textContent = t(`${data.total} matching / ${data.pending_total} pending · ${offset + (items.length ? 1 : 0)}–${offset + items.length}`, `匹配 ${data.total} / 待处理 ${data.pending_total} · ${offset + (items.length ? 1 : 0)}–${offset + items.length}`);
      for (const [index, item] of items.entries()) {
        const card = element("div", "", { className: "ledger-image-card" });
        const button = element("button", "", { className: "ledger-image-preview", "aria-label": item.path });
        const img = element("img", "", { alt: item.name, loading: "lazy", src: thumbUrl(item.path, 360) });
        button.append(img);
        button.addEventListener("click", () => pick(index));
        const label = element("label");
        const checkbox = element("input", "", { type: "checkbox", value: item.path });
        checkbox.checked = selected.has(item.path);
        checkbox.addEventListener("change", () => {
          if (checkbox.checked) selected.add(item.path); else selected.delete(item.path);
          updateSelection();
        });
        label.append(checkbox, element("span", item.subpath || item.name));
        card.append(button, label);
        grid.append(card);
      }
      if (!items.length) grid.append(element("p", t("No matching pending images.", "没有匹配的待处理图片。")));
      prev.disabled = offset === 0;
      next.disabled = !data.has_more;
      updateSelection();
    } catch (error) {
      if (request === generation && box.isConnected) count.textContent = String(error.message || error);
    }
  };
  prev.addEventListener("click", () => { offset = Math.max(0, offset - limit); void load(); });
  next.addEventListener("click", () => { offset += limit; void load(); });
  search.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => { offset = 0; void load(); }, 250); });
  sort.addEventListener("change", () => { offset = 0; void load(); });
  selectPage.addEventListener("click", () => { items.forEach((item) => selected.add(item.path)); updateSelection(); });
  clear.addEventListener("click", () => { selected.clear(); updateSelection(); });
  batch.addEventListener("click", async () => {
    try { await onBatch([...selected]); box.close(); } catch (error) { count.textContent = String(error.message || error); }
  });
  run.addEventListener("click", async () => {
    run.disabled = true;
    try { await onRun(items[active].path); box.close(); } catch (error) { count.textContent = String(error.message || error); run.disabled = false; }
  });
  box.addEventListener("keydown", (event) => {
    if (["INPUT", "SELECT"].includes(event.target.tagName)) return;
    if (["ArrowLeft", "ArrowRight"].includes(event.key)) {
      event.preventDefault();
      pick(Math.max(0, Math.min(items.length - 1, active + (event.key === "ArrowRight" ? 1 : -1))));
    }
  });
  box.addEventListener("close", () => { ++generation; clearTimeout(timer); });
  await load();
}

export async function history({ t, fetchJson, thumbUrl, videoUrl, onRun, onReset }) {
  const { box, body } = dialog(t("Source & video history", "原图与成片记录"), t);
  const bar = element("div", "", { className: "ledger-toolbar" });
  const search = element("input", "", { type: "search", placeholder: t("Source or workflow", "搜索原图或工作流"), "aria-label": t("Search history", "搜索历史") });
  const count = element("span", "", { "aria-live": "polite" });
  const prev = element("button", t("Previous", "上一页")), next = element("button", t("Next", "下一页"));
  bar.append(search, count, prev, next);
  const list = element("div", "", { className: "ledger-history-list" });
  body.append(bar, list);
  let offset = 0, generation = 0, timer;
  const limit = 24;
  const load = async () => {
    const request = ++generation;
    try {
      const data = await fetchJson(`/image_ledger/global/history?${new URLSearchParams({ offset: String(offset), limit: String(limit), q: search.value.trim() })}`);
      if (request !== generation || !box.isConnected) return;
      list.replaceChildren();
      count.textContent = t(`${data.total} records`, `${data.total} 条记录`);
      for (const item of data.items) {
        const row = element("article", "", { className: "ledger-history-row" });
        if (item.source_available) row.append(element("img", "", { src: thumbUrl(item.source, 240), loading: "lazy", alt: item.rel_path }));
        const info = element("div");
        info.append(element("strong", item.rel_path), element("p", `${item.workflow_name || "—"} · ${new Date(item.created_at * 1000).toLocaleString()} · ${item.state === "pending" ? t("Pending", "待处理") : t("Completed", "已完成")}`));
        if (item.video) {
          const video = element("video", "", { controls: "", preload: "none", src: videoUrl(item.video) });
          info.append(video);
        } else info.append(element("p", t("Video unavailable or this is a manual record.", "视频已丢失或此条为手动记录。")));
        const rerun = element("button", t("Rerun", "重跑这张"));
        rerun.disabled = !item.source_available;
        rerun.addEventListener("click", async () => {
          rerun.disabled = true;
          try { await onRun(item.source, true); box.close(); } catch (error) { count.textContent = String(error.message || error); rerun.disabled = false; }
        });
        const reset = element("button", t("Clear completed status", "清除完成标记"));
        reset.disabled = item.state === "pending";
        reset.addEventListener("click", async () => {
          reset.disabled = true;
          try { await onReset(item.sha256); await load(); } catch (error) { count.textContent = String(error.message || error); reset.disabled = false; }
        });
        info.append(rerun, reset);
        row.append(info);
        list.append(row);
      }
      if (!data.items.length) list.append(element("p", t("No records yet. Completed videos will appear here.", "还没有记录，成功生成的成片会显示在这里。")));
      prev.disabled = offset === 0;
      next.disabled = offset + data.items.length >= data.total;
    } catch (error) { if (box.isConnected) count.textContent = String(error.message || error); }
  };
  prev.addEventListener("click", () => { offset = Math.max(0, offset - limit); void load(); });
  next.addEventListener("click", () => { offset += limit; void load(); });
  search.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => { offset = 0; void load(); }, 250); });
  box.addEventListener("close", () => { ++generation; clearTimeout(timer); });
  await load();
}
