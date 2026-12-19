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
var render_default = render;
export {
  cards,
  render_default as default,
  render
};
