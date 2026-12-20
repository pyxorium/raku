// src/render.js
var LIMITS = Object.freeze({ question: 140, explanation: 280, choice: 60, minChoices: 2, maxChoices: 6 });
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

// src/view.js
var WQ = 0;
var DATA_JS = "/.well-known/web-tiles/data.js";
var THEME_KEYS = Object.freeze([
  "--wq-color-bg",
  "--wq-color-text",
  "--wq-color-accent",
  "--wq-color-accent-fg",
  "--wq-color-muted",
  "--wq-color-border",
  "--wq-color-surface"
]);
var COLOUR = /^[#a-z0-9(),.%\s/+-]{1,64}$/i;
var MAX_COUNT = 1e9;
var WORDS = Object.freeze({
  title: "Article Poll",
  noHost: "A webquilting patch. In a post it shows the question; a host such as Raku opens it so readers can vote.",
  inspector: "Its settings are edited in webquilting\u2019s own panel.",
  notReady: "This poll isn\u2019t ready yet.",
  closed: "Closed",
  yours: "Your vote",
  takeBack: "Take back my vote",
  signIn: "Choose an answer to sign in and vote.",
  failed: "Couldn\u2019t save your vote. Try again.",
  public: "You can change your vote or take it back, until the poll is closed. Votes are kept on your public atproto account.",
  publicClosed: "The poll is now closed, thank you for voting."
});
function tally(total, closed = false) {
  const n = Math.max(0, total | 0);
  const words = n === 0 ? "No votes yet" : n === 1 ? "1 vote" : `${n.toLocaleString("en-US")} votes`;
  return closed && n > 0 ? `Final count: ${words}` : words;
}
function okColour(v, supports = globalThis.CSS && typeof globalThis.CSS.supports === "function" ? (x) => globalThis.CSS.supports("color", x) : null) {
  if (typeof v !== "string" || !COLOUR.test(v.trim()) || /url|var|expression/i.test(v)) return false;
  return supports ? !!supports(v.trim()) : true;
}
function readTheme(raw, supports) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = {};
  for (const k of THEME_KEYS) if (okColour(raw[k], supports)) out[k] = raw[k].trim();
  return Object.keys(out).length ? out : null;
}
var choiceIndex = (v) => Number.isInteger(v) && v >= 0 && v <= 5 ? v : null;
function readMessage(raw, supports) {
  if (!raw || typeof raw !== "object" || raw.wq !== WQ || typeof raw.type !== "string") return null;
  if (raw.type === "init") {
    return {
      type: "init",
      surface: typeof raw.surface === "string" ? raw.surface : "",
      attrs: raw.attrs && typeof raw.attrs === "object" ? raw.attrs : {},
      scheme: raw.ui && (raw.ui.colorScheme === "dark" || raw.ui.colorScheme === "light") ? raw.ui.colorScheme : null,
      theme: readTheme(raw.theme, supports)
    };
  }
  if (raw.type === "attrs") return { type: "attrs", attrs: raw.attrs && typeof raw.attrs === "object" ? raw.attrs : {} };
  if (raw.type === "counts") {
    const counts = Array.isArray(raw.counts) && raw.counts.length <= 6 && raw.counts.every((n) => Number.isInteger(n) && n >= 0 && n <= MAX_COUNT) ? raw.counts.slice() : null;
    return { type: "counts", counts, yours: choiceIndex(raw.yours), closed: raw.closed === true, signedIn: raw.signedIn === true, failed: raw.failed === true };
  }
  return null;
}
function voteMessage(choice) {
  return { wq: WQ, type: "vote", choice: choiceIndex(choice) };
}
function sizeMessage(height) {
  return { wq: WQ, type: "size", height: Math.max(0, Math.ceil(height)) };
}
function createView({ doc, root, send = () => {
} }) {
  const state = {
    started: false,
    attrs: null,
    poll: null,
    counts: null,
    yours: null,
    hostClosed: false,
    signedIn: null,
    failed: false,
    heard: false,
    lastHeight: -1
  };
  const el = (tag, cls, words) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (words !== void 0) e.textContent = words;
    return e;
  };
  function setScheme(scheme) {
    if (scheme) doc.documentElement.dataset.scheme = scheme;
  }
  function setTheme(theme) {
    const s = doc.documentElement.style;
    for (const k of THEME_KEYS) s.removeProperty(k);
    if (theme) {
      doc.documentElement.dataset.host = "seamless";
      for (const [k, v] of Object.entries(theme)) s.setProperty(k, v);
    } else delete doc.documentElement.dataset.host;
  }
  function measure() {
    if (!state.started) return;
    const h = Math.ceil(root.getBoundingClientRect().height);
    if (h === state.lastHeight) return;
    state.lastHeight = h;
    send(sizeMessage(h));
  }
  function note(title, words) {
    const box = el("div", "ap-note");
    box.append(el("p", "ap-note-title", title), el("p", "", words));
    root.replaceChildren(box);
  }
  function waiting() {
    if (state.started) return;
    note(WORDS.title, WORDS.noHost);
  }
  const closed = () => !!(state.poll && state.poll.closed) || state.hostClosed;
  function draw() {
    const p = state.poll;
    if (!p || !p.ready) {
      note(WORDS.title, WORDS.notReady);
      measure();
      return;
    }
    const isClosed = closed();
    const counts = state.counts && state.counts.length === p.choices.length ? state.counts : null;
    const total = counts ? counts.reduce((a, b) => a + b, 0) : 0;
    const box = el("div", `ap ap-live${isClosed ? " ap-is-closed" : ""}`);
    if (isClosed) box.append(el("p", "ap-closed", WORDS.closed));
    const q = el("p", "ap-q", p.question);
    q.id = "ap-q";
    box.append(q);
    if (p.explanation.trim()) box.append(el("p", "ap-x", p.explanation));
    const list = el("ul", "ap-choices");
    list.setAttribute("aria-labelledby", "ap-q");
    p.choices.forEach((c, i) => {
      const li = el("li", "ap-choice");
      const b = el("button", "ap-btn ap-vote");
      b.type = "button";
      b.dataset.apIndex = String(i);
      const mine = state.yours === i;
      b.setAttribute("aria-pressed", mine ? "true" : "false");
      if (isClosed) b.disabled = true;
      const share = counts && total ? counts[i] / total : 0;
      b.style.setProperty("--ap-share", `${Math.round(share * 1e3) / 10}%`);
      const bar = el("span", "ap-bar");
      bar.setAttribute("aria-hidden", "true");
      const label = el("span", "ap-label", c);
      b.append(bar, label);
      if (mine) b.append(el("span", "ap-mine", WORDS.yours));
      if (counts) b.append(el("span", "ap-count", String(counts[i])));
      const said = [c];
      if (counts) said.push(counts[i] === 1 ? "1 vote" : `${counts[i]} votes`);
      if (mine) said.push(WORDS.yours.toLowerCase());
      b.setAttribute("aria-label", said.join(", "));
      b.addEventListener("click", () => choose(i));
      li.append(b);
      list.append(li);
    });
    box.append(list);
    const status = el("p", "ap-status");
    if (counts) status.append(el("span", "ap-tally", tally(total, isClosed)));
    if (!isClosed && state.yours !== null && state.signedIn !== false) {
      const undo = el("button", "ap-undo", WORDS.takeBack);
      undo.type = "button";
      undo.addEventListener("click", () => choose(null));
      status.append(undo);
    }
    if (status.childNodes.length) box.append(status);
    if (!isClosed && state.signedIn === false) box.append(el("p", "ap-signin", WORDS.signIn));
    const live = el("p", "ap-note-line");
    live.setAttribute("role", "status");
    if (state.failed) live.textContent = WORDS.failed;
    box.append(live);
    box.append(el("p", "ap-public", isClosed ? WORDS.publicClosed : WORDS.public));
    const focused = doc.activeElement && root.contains(doc.activeElement) ? doc.activeElement : null;
    const again = focused ? focused.dataset.apIndex ?? (focused.classList.contains("ap-undo") ? "undo" : null) : null;
    root.replaceChildren(box);
    if (again !== null) {
      const back = again === "undo" ? root.querySelector(".ap-undo") || root.querySelector(".ap-vote") : root.querySelector(`.ap-vote[data-ap-index="${again}"]`);
      try {
        back?.focus({ preventScroll: true });
      } catch {
      }
    }
    measure();
  }
  function choose(i) {
    if (!state.poll || !state.poll.ready || closed()) return;
    if (i !== null && state.yours === i) return;
    state.failed = false;
    if (state.signedIn !== false && state.counts && state.counts.length === state.poll.choices.length) {
      const next = state.counts.slice();
      if (state.yours !== null && next[state.yours] > 0) next[state.yours] -= 1;
      if (i !== null) next[i] += 1;
      state.counts = next;
      state.yours = i;
    } else if (state.signedIn !== false) {
      state.yours = i;
    }
    send(voteMessage(i));
    draw();
  }
  function handle(msg) {
    if (!msg) return;
    if (msg.type === "init") {
      setScheme(msg.scheme);
      setTheme(msg.theme);
      state.started = true;
      if (msg.surface !== "view") {
        note(WORDS.title, WORDS.inspector);
        measure();
        return;
      }
      state.attrs = msg.attrs;
      state.poll = poll(msg.attrs);
      draw();
    } else if (msg.type === "attrs") {
      if (!state.started || !state.attrs) return;
      state.attrs = msg.attrs;
      state.poll = poll(msg.attrs);
      draw();
    } else if (msg.type === "counts") {
      if (!state.started || !state.poll) return;
      state.counts = msg.counts;
      state.yours = msg.yours !== null && msg.yours < state.poll.choices.length ? msg.yours : null;
      state.hostClosed = msg.closed;
      state.signedIn = msg.signedIn;
      state.failed = msg.failed;
      state.heard = true;
      draw();
    }
  }
  return { handle, waiting, measure, state, choose };
}
async function start({ doc = document, win = window, waitMs = 1500, importData = (p) => import(
  /* @vite-ignore */
  p
) } = {}) {
  const root = doc.getElementById("ap-root");
  let tp = null;
  const send = (m) => {
    try {
      tp?.sendData(m);
    } catch {
    }
  };
  const view = createView({ doc, root, send });
  const timer = win.setTimeout(() => view.waiting(), waitMs);
  try {
    tp = await importData(DATA_JS);
  } catch {
    win.clearTimeout(timer);
    view.waiting();
    return view;
  }
  if (typeof win.ResizeObserver === "function") new win.ResizeObserver(() => view.measure()).observe(root);
  tp.addDataHandler((raw) => {
    const msg = readMessage(raw);
    if (msg && msg.type === "init") win.clearTimeout(timer);
    view.handle(msg);
  });
  tp.listen();
  return view;
}
if (typeof document !== "undefined" && document.getElementById && document.getElementById("ap-root")) {
  start();
}
export {
  THEME_KEYS,
  WORDS,
  WQ,
  createView,
  okColour,
  readMessage,
  readTheme,
  sizeMessage,
  start,
  tally,
  voteMessage
};
