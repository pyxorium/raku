// The tabs, as data: which are open, which is in front, each one's history. No DOM here (tested in Node).
//
// A tab shows a tile (its at:// address), your shelf (raku:shelf), an account's tiles (raku:tiles/<actor>),
// a table (raku:table/…), Discover or search results (raku:discover…, raku:search/…, stage 6), a record shown by its
// renderer (at://…/<collection>/<rkey>, renderer tiles) or the first
// screen (address null), or a way taken through a portal (raku:way/…, ways). Back and forward
// move through the addresses that tab has shown. Each place in a tab's history can keep a little state beside its
// address (ways: the door a portal led through, and which exit you left by), for this visit only: a reload keeps the
// addresses, not the state. The open tabs are kept in the page's own address
// (the part after #), so a reload or a copied link reopens the same set:
//   #t=<at:// address, encoded>,<…>&a=<the tab in front, from 0>       (an empty slot = a first screen)

import { TABS, RENDERERS } from './config.js';
import { parseTarget, opensHere } from './address.js';

let nextId = 1;
const newTab = (uri = null, state = null) => ({ id: `t${nextId++}`, history: [uri], states: [state], at: 0, moved: 'open' });
export const current = (tab) => tab.history[tab.at];
/** The state kept beside a place in a tab's history (the one shown, by default), or null. */
export const stateAt = (tab, i = tab.at) => (tab.states && i >= 0 && i < tab.states.length ? tab.states[i] || null : null);

export function createTabs({ max = TABS.max, renderers = RENDERERS } = {}) {
  let tabs = [newTab()];
  let active = tabs[0].id;
  const listeners = new Set();
  const changed = (what) => listeners.forEach((f) => f(what));
  const find = (id) => tabs.find((t) => t.id === id);

  return {
    get list() { return tabs; },
    get active() { return find(active); },
    get full() { return tabs.length >= max; },
    max,
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },

    /** Opens a new tab (a tile, or the first screen). → the tab, or null when the cap is reached. */
    open(uri = null, { front = true, state = null } = {}) {
      if (tabs.length >= max) return null;
      const t = newTab(uri, state);
      tabs.push(t);
      if (front) active = t.id;
      changed({ type: 'open', id: t.id });
      return t;
    },

    /** Shows another address in a tab (the address box, a pick); drops any forward history. */
    go(id, uri, state = null) {
      const t = find(id);
      if (!t) return;
      if (current(t) === uri) { t.states[t.at] = state; t.moved = 'go'; changed({ type: 'reload', id }); return; }
      t.history = t.history.slice(0, t.at + 1);
      t.states = t.states.slice(0, t.at + 1);
      t.history.push(uri);
      t.states.push(state);
      t.at = t.history.length - 1;
      t.moved = 'go';
      changed({ type: 'go', id });
    },

    /** The address of the place a tab is at now, changed without going anywhere (a world just saved for the first time
     *  becomes its record's address: round 9). The tab's pane must already show it, so nothing reloads. */
    replace(id, uri, state = null) {
      const t = find(id);
      if (!t || t.at < 0) return;
      t.history[t.at] = uri;
      t.states[t.at] = state;
      changed({ type: 'replace', id });
    },

    canBack(id) { const t = find(id); return !!t && t.at > 0; },
    canForward(id) { const t = find(id); return !!t && t.at < t.history.length - 1; },
    back(id) { const t = find(id); if (t && t.at > 0) { t.at--; t.moved = 'back'; changed({ type: 'go', id }); } },
    forward(id) { const t = find(id); if (t && t.at < t.history.length - 1) { t.at++; t.moved = 'forward'; changed({ type: 'go', id }); } },

    activate(id) { if (find(id) && active !== id) { active = id; changed({ type: 'activate', id }); } },

    /** Closes a tab; the last tab closing leaves a fresh first screen. */
    close(id) {
      const i = tabs.findIndex((t) => t.id === id);
      if (i < 0) return;
      tabs.splice(i, 1);
      if (!tabs.length) tabs.push(newTab());
      if (active === id) active = tabs[Math.min(i, tabs.length - 1)].id;
      changed({ type: 'close', id });
    },

    /** The hash that reopens these tabs. */
    toHash() {
      const t = tabs.map((x) => (current(x) ? encodeURIComponent(current(x)) : '')).join(',');
      const a = tabs.findIndex((x) => x.id === active);
      return `#t=${t}&a=${a}`;
    },

    /** Reopens tabs from a hash (unknown or invalid addresses become first screens). */
    fromHash(hash) {
      const p = new URLSearchParams(String(hash || '').replace(/^#/, ''));
      const t = p.get('t');
      if (t === null) return false;
      const uris = t.split(',').slice(0, max).map((s) => {
        if (!s) return null;
        let v;
        try { v = decodeURIComponent(s); } catch { return null; }
        const r = parseTarget(v);
        // posts (stage 6), other records and collections (open links) open outside Raku, never in a tab; a record with a
        // pinned renderer (renderer tiles, RT2) is the exception: it opens in its tab
        return opensHere(r, renderers) ? r.uri : null;
      });
      tabs = (uris.length ? uris : [null]).map((u) => newTab(u));
      const a = Math.min(Math.max(0, Number(p.get('a')) || 0), tabs.length - 1);
      active = tabs[a].id;
      changed({ type: 'restore' });
      return true;
    },
  };
}
