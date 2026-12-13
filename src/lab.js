// The lab setting for mixed sources (claude/muxl-mixed-sources-notes.md, Round A, MX6; owner, Dec 4: an address-bar flag).
// Off unless turned on, on this device only:
//
//   https://raku.lexicographer.space/#lab-pieces=on    on: a video's pieces are asked of LAB_PIECES.base first, the
//                                                       record's own PDS as fallback (renderer-host's `other`)
//   https://raku.lexicographer.space/#lab-pieces=iroh  on, through the iroh gateway instead (Round C, MX22): pieces
//                                                       asked of LAB_PIECES.iroh first, the PDS as fallback
//   https://raku.lexicographer.space/#lab-pieces=off   off again: exactly as before
//
// The flag is remembered in this browser's storage and taken out of the address at once (the rest of the address, a
// tile's #t=…, stays). While it's on, the console says so at each load and a small "LAB" tag sits beside Raku's name.
// No DOM here: tested in Node (test/lab.test.mjs).

import { LAB_PIECES, PRIVATE_TILES } from './config.js';

/** The flag in an address's hash: { value: 'on' | 'iroh' | 'off', rest: the hash without it } or null when there's none.
 * Any other value means 'on' (muxl-pieces-lab), as before Round C. */
export function readLabFlag(hash, flag = LAB_PIECES.flag) {
  const parts = String(hash || '').replace(/^#/, '').split('&').filter(Boolean);
  let value = null;
  const rest = parts.filter((p) => {
    const [k, v = ''] = p.split('=');
    if (k !== flag) return true;
    const said = v.toLowerCase();
    value = said === 'off' || said === 'iroh' ? said : 'on';
    return false;
  });
  return value ? { value, rest: rest.length ? `#${rest.join('&')}` : '' } : null;
}

/** Whether the lab is on (from storage), after taking a flag in the address into account. Returns { on, base, which }:
 * which is 'on' (muxl-pieces-lab) or 'iroh' (the iroh gateway), base the address renderer-host asks first. */
export function labPieces({ loc = globalThis.location, hist = globalThis.history, storage = null, out = globalThis.console, settings = LAB_PIECES } = {}) {
  const found = readLabFlag(loc?.hash, settings.flag);
  if (found) {
    try {
      if (found.value === 'off') storage?.removeItem(settings.key);
      else storage?.setItem(settings.key, found.value);
    } catch { /* storage refused: the setting lasts this load only */ }
    try { hist?.replaceState(null, '', `${loc.pathname}${loc.search}${found.rest}`); } catch { /* ignore */ }
  }
  let stored = null;
  try { stored = storage?.getItem(settings.key) ?? null; } catch { stored = null; }
  let which = stored === 'on' || stored === 'iroh' ? stored : null;
  if (found && found.value !== 'off' && which !== found.value) which = found.value;  // storage missing or refused
  if (found && found.value === 'off') which = null;
  const on = which !== null;
  const base = which === 'iroh' ? settings.iroh : settings.base;
  try {
    const how = which === 'iroh' ? ', fetched over iroh from the holder by the gateway' : '';
    if (on) out?.log(`Raku lab: pieces from ${new URL(base).host} first (the PDS as fallback${how}). A line per piece below; at the end of a video, a summary. To copy it: copy(rakuLab.summary()). To turn the lab off, open ${loc?.origin || ''}/#${settings.flag}=off`);
    else if (found) out?.log('Raku lab: off. Video pieces come from the PDS only, as before.');
  } catch { /* ignore */ }
  return { on, base, which };
}

/** A plain on/off lab setting (part E1, E-9: #lab-private-tiles=on and =off, PRIVATE_TILES.lab): remembered in this
 * browser's storage, taken out of the address at once (the rest stays), said in the console. → { on }. */
export function labSwitch({ loc = globalThis.location, hist = globalThis.history, storage = null, out = globalThis.console, settings = PRIVATE_TILES.lab,
  what = 'the private tiles lab (Add test tile in My worlds)' } = {}) {
  const found = readLabFlag(loc?.hash, settings.flag);
  if (found) {
    try {
      if (found.value === 'off') storage?.removeItem(settings.key);
      else storage?.setItem(settings.key, 'on');
    } catch { /* storage refused: the setting lasts this load only */ }
    try { hist?.replaceState(null, '', `${loc.pathname}${loc.search}${found.rest}`); } catch { /* ignore */ }
  }
  let on = false;
  try { on = storage?.getItem(settings.key) === 'on'; } catch { on = false; }
  if (found) on = found.value !== 'off';
  try {
    if (on) out?.log(`Raku lab: ${what} is on. To turn it off, open ${loc?.origin || ''}/#${settings.flag}=off`);
    else if (found) out?.log(`Raku lab: ${what} is off.`);
  } catch { /* ignore */ }
  return { on };
}

/** Watches for the flag being pasted while Raku is open: keeps Raku's own listener from reading it as an address and
 * reloads, so the fresh load reads it (labPieces: remembered, taken out of the address, said in the console). */
export function watchLabFlag({ win = globalThis, loc = globalThis.location, settings = LAB_PIECES, reload = () => loc.reload() } = {}) {
  win.addEventListener?.('hashchange', (ev) => {
    if (!readLabFlag(loc.hash, settings.flag)) return;
    ev.stopImmediatePropagation?.();
    reload();
  });
}
