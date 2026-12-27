// Portals between block worlds (Thunderbird Blocks round 9, claude/classicube-round9-notes.md, G1 to G14): the plain rules,
// no DOM (tested in Node, test/portals.test.mjs); app.js does the trips.
//
// A gateway is a group of touching portal panes of one kind in a block world. The tile finds them and reports them
// ({ box: { min: [x, y, z], max: [x, y, z] }, axis: 'ns' | 'we' }); Raku names them (gate-1, gate-2, …) and keeps the
// names in the world's record (`gateways`, `lastGateway`) so signposts can name them. A gateway leads where its
// signpost says: a cafe.thunderbird.way.signpost record in the world author's own account, keyed
// <world's record key>.<gateway's name> (e.g. 3n43qygdbls6i.gate-1), with a `world` (or place, or tile) destination.
//
// The rules shared with the tile (which blocks are panes, which panes join, the order) are written once in the tile's
// build\portal_worlds.py; both are checked against its test worlds (test/fixtures/portal-worlds/).
//
// The "blocks" messages added in round 9 (see blocks.js for the rest):
//   tile → Raku   gateways         { list: [{ box, axis }] }      after a world opens (also inside world-saved)
//   tile → Raku   gateway-entered  { box, axis, at, facing, yaw, changed, uri? }
//   tile → Raku   arrived          { placed }
//   Raku → tile   note             { text }                       one yellow line in the game's chat
//   Raku → tile   step-out         { box, axis? }                 "Stay": one step out from that gateway
//   Raku → tile   welcome's world and world-load gain uri and arrive: { box, axis }

import { BLOCKS_DOWN, packName } from './blocks.js';

export const WORLD = 'cafe.thunderbird.blocks.world';
export const MAX_GATEWAYS = 64;
const PANE_NS = 67, PANE_WE = 68;
const GATE_ID = /^gate-([1-9][0-9]{0,5})$/;

// ---------- reading a world's file (.cw: gzip, then NBT) ----------
async function gunzip(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
/** A small NBT reader: compounds as objects, byte arrays as views (no copy), lists as arrays. */
function readNbt(b) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let i = 0;
  const text = () => { const n = dv.getUint16(i); i += 2; const s = new TextDecoder().decode(b.subarray(i, i + n)); i += n; return s; };
  function value(t) {
    switch (t) {
      case 1: return dv.getInt8(i++);
      case 2: { const v = dv.getInt16(i); i += 2; return v; }
      case 3: { const v = dv.getInt32(i); i += 4; return v; }
      case 4: i += 8; return 0;
      case 5: { const v = dv.getFloat32(i); i += 4; return v; }
      case 6: i += 8; return 0;
      case 7: { const n = dv.getInt32(i); i += 4; if (n < 0 || i + n > b.length) throw new Error('bad array'); const v = b.subarray(i, i + n); i += n; return v; }
      case 8: return text();
      case 9: { const et = b[i++]; const n = dv.getInt32(i); i += 4; const out = []; for (let k = 0; k < n; k++) out.push(value(et)); return out; }
      case 10: { const o = {}; for (;;) { const tt = b[i++]; if (tt === 0) return o; const name = text(); o[name] = value(tt); } }
      case 11: { const n = dv.getInt32(i); i += 4 + 4 * n; return null; }
      case 12: { const n = dv.getInt32(i); i += 4 + 8 * n; return null; }
      default: throw new Error(`NBT tag ${t}`);
    }
  }
  if (b[i++] !== 10) throw new Error('not NBT');
  text();
  return value(10);
}
/** A .cw file's bytes → { size: { x, y, z }, blocks, blocks2, names: Map(id → name) }, or null when it isn't one. */
export async function readCw(bytes) {
  try {
    const raw = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const root = readNbt(await gunzip(raw));
    const x = root.X & 0xffff, y = root.Y & 0xffff, z = root.Z & 0xffff;
    const blocks = root.BlockArray;
    if (!x || !y || !z || !(blocks instanceof Uint8Array) || blocks.length !== x * y * z) return null;
    const blocks2 = root.BlockArray2 instanceof Uint8Array && root.BlockArray2.length === blocks.length ? root.BlockArray2 : null;
    const defs = root.Metadata && root.Metadata.CPE && root.Metadata.CPE.BlockDefinitions;
    const names = new Map();
    if (defs && typeof defs === 'object') {
      for (const d of Object.values(defs)) {
        if (!d || typeof d !== 'object') continue;
        const id = typeof d.ID2 === 'number' ? d.ID2 & 0xffff : typeof d.ID === 'number' ? d.ID & 0xff : null;
        if (id != null && typeof d.Name === 'string') names.set(id, d.Name);
      }
    }
    return { size: { x, y, z }, blocks, blocks2, names };
  } catch { return null; }
}

/** Which ids are panes in this world (portal_worlds.py's rule): 67 named "Portal pane-NS" and 68 "Portal pane-WE", or
 *  both when the world defines neither (the tile adds them as the world opens). → { 67?: 'ns', 68?: 'we' } */
export function paneKinds(names) {
  if (!names.has(PANE_NS) && !names.has(PANE_WE)) return { [PANE_NS]: 'ns', [PANE_WE]: 'we' };
  const out = {};
  if (names.get(PANE_NS) === 'Portal pane-NS') out[PANE_NS] = 'ns';
  if (names.get(PANE_WE) === 'Portal pane-WE') out[PANE_WE] = 'we';
  return out;
}

/** The shared order: smallest x, then z, then y, then 'ns' before 'we'. */
export const gateOrder = (a, b) => (a.box.min[0] - b.box.min[0]) || (a.box.min[2] - b.box.min[2]) || (a.box.min[1] - b.box.min[1]) || (a.axis < b.axis ? -1 : a.axis > b.axis ? 1 : 0);

/** A world read by readCw → its gateways in the shared order, at most MAX_GATEWAYS: [{ box, axis }]. */
export function findGateways(cw) {
  const { size: { x: W, y: H, z: L }, blocks, blocks2 } = cw;
  const kinds = paneKinds(cw.names);
  const ids = Object.keys(kinds).map(Number);
  if (!ids.length) return [];
  const idAt = (i) => (blocks2 && blocks2[i] ? -1 : blocks[i]);
  const seen = new Uint8Array(blocks.length);
  const found = [];
  const OY = W * L;
  for (let i = 0; i < blocks.length; i++) {
    const id = blocks[i];
    if ((id !== PANE_NS && id !== PANE_WE) || seen[i] || !kinds[idAt(i)]) continue;
    const kind = idAt(i);
    const min = [Infinity, Infinity, Infinity], max = [-1, -1, -1];
    const stack = [i]; seen[i] = 1;
    while (stack.length) {
      const j = stack.pop();
      const x = j % W, z = Math.floor(j / W) % L, y = Math.floor(j / OY);
      if (x < min[0]) min[0] = x; if (y < min[1]) min[1] = y; if (z < min[2]) min[2] = z;
      if (x > max[0]) max[0] = x; if (y > max[1]) max[1] = y; if (z > max[2]) max[2] = z;
      const near = [x + 1 < W ? j + 1 : -1, x > 0 ? j - 1 : -1, y + 1 < H ? j + OY : -1, y > 0 ? j - OY : -1, z + 1 < L ? j + W : -1, z > 0 ? j - W : -1];
      for (const k of near) if (k >= 0 && !seen[k] && idAt(k) === kind) { seen[k] = 1; stack.push(k); }
    }
    found.push({ box: { min, max }, axis: kinds[kind] });
  }
  return found.sort(gateOrder).slice(0, MAX_GATEWAYS);
}

/** A gateway as a tile or a record gives it, checked → { box, axis } or null. */
export function readGateway(g) {
  if (!g || typeof g !== 'object' || !g.box || !Array.isArray(g.box.min) || !Array.isArray(g.box.max)) return null;
  const ok = (a) => a.length === 3 && a.every((v) => Number.isInteger(v) && v >= 0 && v <= 32767);
  if (!ok(g.box.min) || !ok(g.box.max)) return null;
  if (!g.box.min.every((v, k) => v <= g.box.max[k])) return null;
  if (g.axis !== 'ns' && g.axis !== 'we') return null;
  return { box: { min: [...g.box.min], max: [...g.box.max] }, axis: g.axis };
}
/** A tile's `gateways` list (or world-saved's), checked: [{ box, axis }] in the shared order, at most MAX_GATEWAYS. */
export function readGatewayList(list) {
  return (Array.isArray(list) ? list : []).map(readGateway).filter(Boolean).sort(gateOrder).slice(0, MAX_GATEWAYS);
}
/** A world record's named gateways → { gateways: [{ id, box, axis, label }], lastGateway } (none: an empty list, 0). */
export function readNamedGateways(value) {
  const out = [];
  const seenIds = new Set();
  for (const g of Array.isArray(value && value.gateways) ? value.gateways.slice(0, MAX_GATEWAYS) : []) {
    const r = readGateway(g);
    if (!r || typeof g.id !== 'string' || !GATE_ID.test(g.id) || seenIds.has(g.id)) continue;
    seenIds.add(g.id);
    out.push({ id: g.id, ...r, label: typeof g.label === 'string' ? g.label.slice(0, 300) : '' });
  }
  const highest = out.reduce((m, g) => Math.max(m, gateNumber(g.id)), 0);
  const last = Number.isInteger(value && value.lastGateway) && value.lastGateway >= 0 ? value.lastGateway : 0;
  return { gateways: out, lastGateway: Math.max(last, highest), named: Array.isArray(value && value.gateways) };
}
export const gateNumber = (id) => { const m = GATE_ID.exec(id || ''); return m ? Number(m[1]) : 0; };

/** Do two boxes overlap, allowing a gap of `slack` blocks (a gateway moved a block still counts)? */
export function boxesTouch(a, b, slack = 0) {
  for (let k = 0; k < 3; k++) if (a.min[k] > b.max[k] + slack || b.min[k] > a.max[k] + slack) return false;
  return true;
}

/**
 * Names for the gateways a world has now (G2), given the names it had (its record): a gateway that overlaps an old one of
 * the same kind keeps that name (even widened, or moved a block); a new one gets the next number after the highest ever
 * given (lastGateway), so a removed gateway's name is never given again. Labels go with their names. With no names yet
 * (a world saved before round 9), the gateways are numbered in the shared order: gate-1 is the first.
 *   current: [{ box, axis }] (in the shared order); before: readNamedGateways(record) → { gateways: [{ id, box, axis, label }], lastGateway }
 */
export function nameGateways(current, before = { gateways: [], lastGateway: 0, named: false }) {
  const now = readGatewayList(current);
  if (!before.named) {
    const gateways = now.map((g, i) => ({ id: `gate-${i + 1}`, ...g, label: '' }));
    return { gateways, lastGateway: gateways.length };
  }
  const old = before.gateways.slice();
  const taken = new Set();
  const out = now.map((g) => {
    // the same box first, then an overlap, then a block away
    const pick = [0, 0, 1].map((slack, pass) => old.find((o) => !taken.has(o.id) && o.axis === g.axis
      && (pass === 0 ? JSON.stringify(o.box) === JSON.stringify(g.box) : boxesTouch(o.box, g.box, slack)))).find(Boolean);
    if (pick) { taken.add(pick.id); return { id: pick.id, ...g, label: pick.label || '' }; }
    return { ...g, id: null, label: '' };
  });
  let last = before.lastGateway;
  for (const g of out) if (!g.id) g.id = `gate-${++last}`;
  return { gateways: out, lastGateway: last };
}

/** The named gateway a tile's gateway-entered means: the one whose box overlaps the box walked into (same kind). */
export function gatewayAt(named, box, axis) {
  return named.find((g) => g.axis === axis && boxesTouch(g.box, box)) || null;
}
/** A gateway's shown name: its label, else "Gateway N". */
export const gatewayName = (g) => (g && g.label) || `Gateway ${gateNumber(g && g.id) || '?'}`;
/** The signpost of a world's gateway: the world author's record key for it. */
export const gateSignpostKey = (worldRkey, id) => `${worldRkey}.${id}`;

/** A gateway-entered message, checked → { box, axis, changed, facing } or null. */
export function readGatewayEntered(p) {
  if (!p || p.kind !== 'gateway-entered') return null;
  const g = readGateway(p);
  if (!g) return null;
  return { ...g, changed: p.changed === true, facing: ['north', 'east', 'south', 'west'].includes(p.facing) ? p.facing : null };
}

// ---------- messages to the tile ----------
const NOTE_MAX = 120;
export const noteMessage = (text) => ({ action: BLOCKS_DOWN, payload: { kind: 'note', text: String(text || '').slice(0, NOTE_MAX) } });
export const stepOutMessage = (g) => ({ action: BLOCKS_DOWN, payload: { kind: 'step-out', box: g.box, axis: g.axis } });
/** world-load (G6): a world handed to the running tile, in place, with its pack, its address and where to arrive. */
export function worldLoadMessage({ name, bytes, pack = null, uri = null, arrive = null, own = false, home = false, picture = null }) {
  const payload = { kind: 'world-load', name, bytes };
  if (own === true) payload.own = true;           // building together (BT20): the player's own record (Save and join)
  if (home === true) payload.home = true;         // Dango Blocks stage 4: the player's own saved home
  if (picture && picture.bytes) payload.picture = picture;   // (DG30: the room of the pet whose home this is)
  if (packName(pack)) payload.pack = pack;
  if (typeof uri === 'string') payload.uri = uri;
  if (arrive && readGateway(arrive)) payload.arrive = { box: arrive.box, axis: arrive.axis };
  return { action: BLOCKS_DOWN, payload };
}

// The words (G3, G6, G8, and the owner's Dec 8 answer for posts).
export const NOTES = Object.freeze({
  nowhere: "This doesn't lead anywhere yet.",
  blocked: 'The way is blocked.',
  save: 'Save this world to link its gateways.',
  closed: 'The gateway was closed; you arrive at the start.',
  inPost: 'Open this world in its own tab to travel through its gateways.',
});
