// src/render.js
var LIMITS = Object.freeze({ question: 140, explanation: 280, choice: 60, minChoices: 2, maxChoices: 6 });
var RAKU = "https://raku.lexicographer.space/";
var POST_URI = /^at:\/\/did:[a-z0-9]+:[a-zA-Z0-9._:%-]+\/site\.standard\.document\/[a-zA-Z0-9._~:-]{1,512}$/;
var esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
var text = (v) => typeof v === "string" ? v : "";
function poll(attrs) {
  const a = attrs && typeof attrs === "object" ? attrs : {};
  const question = text(a.question);
  const explanation = text(a.explanation);
  const raw = Array.isArray(a.choices) ? a.choices : [];
  const choices = raw.map(text);
  const ready = question.trim().length > 0 && raw.length >= LIMITS.minChoices && raw.length <= LIMITS.maxChoices && raw.every((c) => typeof c === "string" && c.trim().length > 0);
  return { question, explanation, choices: choices.slice(0, LIMITS.maxChoices), closed: a.closed === true, ready };
}
function rakuLink(uri) {
  if (typeof uri !== "string" || !POST_URI.test(uri)) return null;
  return `${RAKU}#t=${encodeURIComponent(uri)}&a=0`;
}
function render(attrs = {}, ctx = { mode: "view" }) {
  const p = poll(attrs);
  const edit = ctx && ctx.mode === "edit";
  if (!p.ready) {
    const words = edit ? "Add a question and two to six choices in the settings." : "";
    return { html: words ? `<div class="ap ap-empty"><p class="ap-hint">${esc(words)}</p></div>` : '<div class="ap ap-empty"></div>' };
  }
  const link = rakuLink(ctx && ctx.post && ctx.post.uri);
  const choice = (c) => link ? `<li class="ap-choice"><a class="ap-btn" href="${esc(link)}">${esc(c)}</a></li>` : `<li class="ap-choice"><span class="ap-btn">${esc(c)}</span></li>`;
  const head = p.closed ? '<p class="ap-closed">Closed</p>' : "";
  const why = p.explanation.trim() ? `<p class="ap-x">${esc(p.explanation)}</p>` : "";
  const foot = link ? `<p class="ap-foot"><a class="ap-go" href="${esc(link)}">${p.closed ? "See the results in Raku" : "Vote in Raku"}</a></p>` : `<p class="ap-foot">${p.closed ? "Open this post in Raku to see the results." : "Open this post in Raku to vote."}</p>`;
  return {
    html: `<div class="ap${p.closed ? " ap-is-closed" : ""}" data-ap-count="${p.choices.length}">${head}<p class="ap-q">${esc(p.question)}</p>${why}<ul class="ap-choices">${p.choices.map(choice).join("")}</ul>${foot}</div>`
  };
}
var render_default = render;
export {
  LIMITS,
  RAKU,
  render_default as default,
  poll,
  rakuLink,
  render
};
