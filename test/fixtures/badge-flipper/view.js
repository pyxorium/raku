// src/render.js
var RAW_CID = /^[a-z0-9]+$/i;
var MAX_CARDS = 20;
var LAYOUTS = ["stack", "row"];
var SIZES = ["small", "medium", "large"];
var esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function blobCid(v) {
  if (!v || typeof v !== "object" || v.$type !== "blob" || !v.ref || typeof v.ref.$link !== "string") return null;
  return RAW_CID.test(v.ref.$link) ? v.ref.$link : null;
}
var posInt = (v) => Number.isInteger(v) && v > 0 && v <= 2e4 ? v : null;
function cards(attrs) {
  const list = attrs && Array.isArray(attrs.images) ? attrs.images : [];
  const out = [];
  for (const item of list) {
    if (out.length >= MAX_CARDS) break;
    const cid = blobCid(item && item.image);
    if (!cid) continue;
    out.push({
      cid,
      alt: typeof item.alt === "string" ? item.alt.slice(0, 1e3) : "",
      width: posInt(item.width),
      height: posInt(item.height)
    });
  }
  return out;
}
function render(attrs = {}, ctx = { mode: "view" }) {
  const a = attrs && typeof attrs === "object" ? attrs : {};
  const layout = LAYOUTS.includes(a.layout) ? a.layout : "stack";
  const size = SIZES.includes(a.size) ? a.size : "medium";
  const list = cards(a);
  if (!list.length) {
    const words = ctx && ctx.mode === "edit" ? "Add badges in the settings." : "";
    return { html: words ? `<div class="bf bf-empty"><p class="bf-hint">${esc(words)}</p></div>` : '<div class="bf bf-empty"></div>' };
  }
  const items = list.map((c, i) => {
    const dims = (c.width ? ` width="${c.width}"` : "") + (c.height ? ` height="${c.height}"` : "");
    return `<li class="bf-card" data-bf-index="${i}"><img src="blob-ref:${c.cid}" alt="${esc(c.alt)}"${dims} loading="lazy" decoding="async"></li>`;
  }).join("");
  return {
    html: `<div class="bf bf-${layout} bf-${size}" data-bf-count="${list.length}"><ul class="bf-cards">${items}</ul></div>`
  };
}

// src/view.js
var WQ = 0;
var DATA_JS = "/.well-known/web-tiles/data.js";
var RAW_CID2 = /^[a-z0-9]+$/i;
var BLOB_REF = /^blob-ref:([a-z0-9]+)$/i;
function stepper(n) {
  const size = Math.max(0, n | 0);
  return {
    next: (i) => size ? (i + 1) % size : 0,
    prev: (i) => size ? (i - 1 + size) % size : 0,
    clamp: (i) => size ? Math.min(Math.max(0, i | 0), size - 1) : 0
  };
}
function readMessage(raw) {
  if (!raw || typeof raw !== "object" || raw.wq !== WQ || typeof raw.type !== "string") return null;
  if (raw.type === "init") {
    return {
      type: "init",
      surface: typeof raw.surface === "string" ? raw.surface : "",
      attrs: raw.attrs && typeof raw.attrs === "object" ? raw.attrs : {},
      scheme: raw.ui && (raw.ui.colorScheme === "dark" || raw.ui.colorScheme === "light") ? raw.ui.colorScheme : null
    };
  }
  if (raw.type === "attrs") return { type: "attrs", attrs: raw.attrs && typeof raw.attrs === "object" ? raw.attrs : {} };
  if (raw.type === "media") return { type: "media", blobs: raw.blobs && typeof raw.blobs === "object" ? raw.blobs : {} };
  return null;
}
function asBlob(v) {
  if (typeof Blob !== "undefined" && v instanceof Blob) return v;
  if (v && typeof v === "object" && typeof v.arrayBuffer === "function" && typeof v.size === "number" && typeof v.type === "string") return v;
  if (v instanceof ArrayBuffer) return new Blob([v]);
  if (ArrayBuffer.isView(v)) return new Blob([v]);
  return null;
}
function createView({ doc, root, urls = globalThis.URL, reducedMotion = () => false }) {
  const state = { started: false, attrs: null, index: 0, count: 0, urls: /* @__PURE__ */ new Map() };
  let live = null;
  function setScheme(scheme) {
    if (scheme) doc.documentElement.dataset.scheme = scheme;
  }
  function note(title, words) {
    const box = doc.createElement("div");
    box.className = "bf-note";
    const h = doc.createElement("p");
    h.className = "bf-note-title";
    h.textContent = title;
    const p = doc.createElement("p");
    p.textContent = words;
    box.append(h, p);
    root.replaceChildren(box);
    live = null;
  }
  function waiting() {
    if (state.started) return;
    note("Badge flipper", "A webquilting patch. It shows itself when a host opens it in view mode, such as Raku reading a webquilt post.");
  }
  function swapPictures() {
    for (const img of root.querySelectorAll("img[data-bf-cid]")) {
      const url = state.urls.get(img.dataset.bfCid);
      if (url && img.getAttribute("src") !== url) img.setAttribute("src", url);
    }
  }
  function draw() {
    const html = render(state.attrs || {}, { mode: "view" }).html;
    const t = doc.createElement("template");
    t.innerHTML = html;
    for (const img of t.content.querySelectorAll("img")) {
      const m = BLOB_REF.exec(img.getAttribute("src") || "");
      img.removeAttribute("src");
      if (m) img.dataset.bfCid = m[1];
    }
    root.replaceChildren(t.content);
    swapPictures();
    enliven();
  }
  function enliven() {
    const bf = root.querySelector(".bf");
    const cards2 = bf ? [...bf.querySelectorAll(".bf-card")] : [];
    state.count = cards2.length;
    if (!bf || !cards2.length) {
      live = null;
      note("Badge flipper", "No badges in this block yet.");
      return;
    }
    bf.classList.add("bf-live");
    bf.classList.toggle("bf-calm", !!reducedMotion());
    const steps = stepper(cards2.length);
    state.index = steps.clamp(state.index);
    const counter = doc.createElement("p");
    counter.className = "bf-counter";
    counter.setAttribute("aria-live", "polite");
    const dots = cards2.map((_, i) => {
      const b = doc.createElement("button");
      b.type = "button";
      b.className = "bf-dot";
      b.setAttribute("aria-label", `Badge ${i + 1} of ${cards2.length}`);
      b.addEventListener("click", () => show(i));
      return b;
    });
    const button = (cls, label, text, go) => {
      const b = doc.createElement("button");
      b.type = "button";
      b.className = `bf-step ${cls}`;
      b.setAttribute("aria-label", label);
      b.textContent = text;
      b.addEventListener("click", go);
      return b;
    };
    const controls = doc.createElement("div");
    controls.className = "bf-controls";
    if (cards2.length > 1) {
      const dotRow = doc.createElement("div");
      dotRow.className = "bf-dots";
      dotRow.append(...dots);
      controls.append(
        button("bf-prev", "Previous badge", "\u2039", () => show(steps.prev(state.index))),
        dotRow,
        button("bf-next", "Next badge", "\u203A", () => show(steps.next(state.index)))
      );
    }
    bf.append(controls, counter);
    for (const c of cards2) {
      c.addEventListener("click", () => show(steps.next(state.index)));
    }
    bf.tabIndex = 0;
    bf.setAttribute("role", "group");
    bf.setAttribute("aria-roledescription", "badge flipper");
    bf.addEventListener("keydown", (e) => {
      const to = e.key === "ArrowRight" || e.key === " " ? steps.next(state.index) : e.key === "ArrowLeft" ? steps.prev(state.index) : e.key === "Home" ? 0 : e.key === "End" ? cards2.length - 1 : null;
      if (to === null) return;
      e.preventDefault();
      show(to);
    });
    function show(i) {
      state.index = steps.clamp(i);
      cards2.forEach((c, k) => {
        const on = k === state.index;
        c.classList.toggle("bf-on", on);
        c.setAttribute("aria-hidden", on ? "false" : "true");
      });
      dots.forEach((d, k) => d.setAttribute("aria-current", k === state.index ? "true" : "false"));
      const alt = cards2[state.index].querySelector("img")?.getAttribute("alt") || "";
      counter.textContent = `${state.index + 1} of ${cards2.length}${alt ? `: ${alt}` : ""}`;
    }
    live = { cards: cards2, dots, counter, show };
    show(state.index);
  }
  function handle(msg) {
    if (!msg) return;
    if (msg.type === "init") {
      setScheme(msg.scheme);
      if (msg.surface !== "view") {
        state.started = true;
        note("Badge flipper", "Its settings are edited in webquilting\u2019s own panel.");
        return;
      }
      state.started = true;
      state.attrs = msg.attrs;
      state.index = 0;
      draw();
    } else if (msg.type === "attrs") {
      if (!state.started || !state.attrs) return;
      state.attrs = msg.attrs;
      draw();
    } else if (msg.type === "media") {
      for (const [cid, v] of Object.entries(msg.blobs)) {
        if (!RAW_CID2.test(cid) || state.urls.has(cid)) continue;
        const b = asBlob(v);
        if (b) state.urls.set(cid, urls.createObjectURL(b));
      }
      swapPictures();
    }
  }
  return { handle, waiting, state, get live() {
    return live;
  } };
}
async function start({ doc = document, win = window, waitMs = 1500, importData = (p) => import(
  /* @vite-ignore */
  p
) } = {}) {
  const root = doc.getElementById("bf-root");
  const reduce = win.matchMedia ? win.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const view = createView({ doc, root, urls: win.URL, reducedMotion: () => !!(reduce && reduce.matches) });
  const timer = win.setTimeout(() => view.waiting(), waitMs);
  let tp = null;
  try {
    tp = await importData(DATA_JS);
  } catch {
    win.clearTimeout(timer);
    view.waiting();
    return view;
  }
  tp.addDataHandler((raw) => {
    const msg = readMessage(raw);
    if (msg && msg.type === "init") win.clearTimeout(timer);
    view.handle(msg);
  });
  tp.listen();
  return view;
}
if (typeof document !== "undefined" && document.getElementById && document.getElementById("bf-root")) {
  start();
}
export {
  WQ,
  asBlob,
  createView,
  readMessage,
  start,
  stepper
};
