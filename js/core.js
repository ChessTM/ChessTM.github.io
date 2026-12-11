// Pure logic (no Firebase): pairing systems, scoring, tie-breaks, shared helpers.

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const fmtNum = n => (n % 1 ? n.toFixed(1) : String(n));
export const fmtRes = r => r === "0.5-0.5" ? "½-½" : r === "bye" ? "bye" : r === "rest" ? "rest" : (r || "");
export const fmtPts = r => r === 1 ? "1" : r === 0.5 ? "½" : r === 0 ? "0" : "";

export function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2200);
}

/* ---------- tournament settings ---------- */
export const SYSTEMS = {
  "swiss-dutch": "Swiss Dutch FIDE (JavaFo)",
  "swiss-ranked": "Swiss Ranked Dutch FIDE (JavaFo)",
  "rr-single": "Single Round Robin",
  "rr-double": "Double Round Robin"
};
export const isRR = t => String(t.system || "").startsWith("rr");
export function settingsOf(t) {
  const win = t.winPts ?? 1, draw = t.drawPts ?? 0.5, bm = t.byeMode || "win";
  return { win, draw, bye: bm === "win" ? win : bm === "draw" ? draw : 0, system: t.system || "swiss-dutch" };
}
export const pointsLabel = t => (t.winPts ?? 1) === 3 ? "3-0, 0-3, 1-1" : "1-0, 0-1, 0.5-0.5";
export const byeLabel = t => ({ win: "Win", draw: "Draw", zero: "Zero" }[t.byeMode || "win"]);

// Starting rank order: rating (high first), then name
export const seedOrder = players => players.slice().sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

/* ---------- scores ---------- */
export function computeStats(players, rounds, S = { win: 1, draw: 0.5, bye: 1 }) {
  const m = {};
  seedOrder(players).forEach((p, i) => m[p.id] = { ...p, sn: i + 1, score: 0, opps: [], colors: [], hasBye: false, results: [], rows: [] });
  const pts = r => r === 1 ? S.win : r === 0.5 ? S.draw : 0;
  rounds.forEach(rd => rd.pairings.forEach(pr => {
    const w = m[pr.white], b = pr.black ? m[pr.black] : null;
    if (!w) return;
    const base = { round: rd.round, board: pr.board };
    if (pr.result === "bye" || pr.result === "rest") {
      const isBye = pr.result === "bye", p = isBye ? S.bye : 0;
      w.score += p; if (isBye) w.hasBye = true;
      w.rows.push({ ...base, vs: null, color: "-", pts: p, res: null, kind: pr.result });
      return;
    }
    if (!b) return;
    if (!pr.result) {
      w.rows.push({ ...base, vs: b.id, color: "w", res: null, kind: "game" });
      b.rows.push({ ...base, vs: w.id, color: "b", res: null, kind: "game" });
      return;
    }
    const [wr, br] = pr.result === "1-0" ? [1, 0] : pr.result === "0-1" ? [0, 1] : [0.5, 0.5];
    w.score += pts(wr); b.score += pts(br);
    w.colors.push("w"); b.colors.push("b"); w.opps.push(b.id); b.opps.push(w.id);
    w.results.push({ round: rd.round, vs: b.id, res: wr }); b.results.push({ round: rd.round, vs: w.id, res: br });
    w.rows.push({ ...base, vs: b.id, color: "w", res: wr, kind: "game" });
    b.rows.push({ ...base, vs: w.id, color: "b", res: br, kind: "game" });
  }));
  return m;
}

// Ranking (optionally only rounds <= upTo)
export function standings(players, rounds, S, upTo) {
  const rs = upTo ? rounds.filter(r => r.round <= upTo) : rounds;
  const m = computeStats(players, rs, S);
  const sc = id => (m[id] ? m[id].score : 0);
  return Object.values(m).map(p => {
    const os = p.opps.map(sc).sort((a, b) => a - b);
    const bh = os.reduce((s, x) => s + x, 0);
    const bc1 = os.length ? bh - os[0] : 0;
    let sb = 0;
    p.results.forEach(r => { if (r.res === 1) sb += sc(r.vs); else if (r.res === 0.5) sb += sc(r.vs) / 2; });
    return { p, bc1, bh, sb };
  }).sort((a, b) => b.p.score - a.p.score || b.bc1 - a.bc1 || b.bh - a.bh || b.sb - a.sb || a.p.sn - b.p.sn)
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

// Performance rating (unrated opponents are counted as 1400)
export function perfRating(p, m) {
  const g = p.results; if (!g.length) return "";
  const avg = g.reduce((s, r) => s + ((m[r.vs] && m[r.vs].rating) > 0 ? m[r.vs].rating : 1400), 0) / g.length;
  const pc = g.reduce((s, r) => s + r.res, 0) / g.length;
  const dp = pc >= 1 ? 800 : pc <= 0 ? -800 : Math.max(-800, Math.min(800, Math.round(-400 * Math.log10(1 / pc - 1))));
  return Math.round(avg + dp);
}

/* ---------- Swiss pairing ---------- */
function giveColors(a, b) {
  const bal = p => p.colors.reduce((s, c) => s + (c === "w" ? 1 : -1), 0);
  const ba = bal(a), bb = bal(b);
  if (ba < bb) return [a, b];
  if (bb < ba) return [b, a];
  const la = a.colors[a.colors.length - 1], lb = b.colors[b.colors.length - 1];
  if (la === "w" && lb !== "w") return [b, a];
  if (lb === "w" && la !== "w") return [a, b];
  return a.sn < b.sn ? [a, b] : [b, a];
}

// system: 'swiss-dutch' (top half vs bottom half inside score groups) or 'swiss-ranked' (1-2, 3-4 by ranking)
export function pairRound(players, rounds, S, system) {
  const m = computeStats(players, rounds, S);
  const dutch = system !== "swiss-ranked";
  let list = dutch
    ? Object.values(m).sort((a, b) => b.score - a.score || a.sn - b.sn)
    : standings(players, rounds, S).map(r => m[r.p.id]);
  let bye = null;
  if (list.length % 2) {
    for (let i = list.length - 1; i >= 0; i--) if (!list[i].hasBye) { bye = list.splice(i, 1)[0]; break; }
    if (!bye) bye = list.pop();
  }
  let steps = 0;
  const solve = (arr, allow) => {
    if (!arr.length) return [];
    if (++steps > 60000) return null;
    const a = arr[0];
    let order = [];
    if (dutch) {
      let g = 1; while (g < arr.length && arr[g].score === a.score) g++;
      const h = Math.floor(g / 2);
      if (g >= 2) { for (let i = h; i < g; i++) order.push(i); for (let i = h - 1; i >= 1; i--) order.push(i); for (let i = g; i < arr.length; i++) order.push(i); }
      else for (let i = 1; i < arr.length; i++) order.push(i);
    } else for (let i = 1; i < arr.length; i++) order.push(i);
    for (const i of order) {
      const b = arr[i];
      if (!allow && a.opps.includes(b.id)) continue;
      const rest = solve(arr.filter((_, k) => k !== 0 && k !== i), allow);
      if (rest) return [giveColors(a, b), ...rest];
    }
    return null;
  };
  let pairs = solve(list, false);
  if (!pairs) { steps = 0; pairs = solve(list, true) || []; }
  const out = pairs.map(([w, b], i) => ({ board: i + 1, white: w.id, black: b.id, result: null }));
  if (bye) out.push({ board: out.length + 1, white: bye.id, black: null, result: "bye" });
  return out;
}

/* ---------- Round robin (circle method). Returns [{round, pairings}] ---------- */
export function roundRobin(players, double) {
  const arr = seedOrder(players).map(p => p.id);
  if (arr.length % 2) arr.push(null);
  const n = arr.length, fixed = arr[0];
  let rot = arr.slice(1);
  const cycle = [];
  for (let r = 0; r < n - 1; r++) {
    const line = [fixed, ...rot], pairs = [];
    for (let i = 0; i < n / 2; i++) {
      let a = line[i], b = line[n - 1 - i];
      if ((r + i) % 2 === 1) [a, b] = [b, a];
      pairs.push([a, b]);
    }
    cycle.push(pairs);
    rot = [rot[rot.length - 1], ...rot.slice(0, -1)];
  }
  const all = [...cycle];
  if (double) cycle.forEach(ps => all.push(ps.map(([a, b]) => [b, a])));
  return all.map((ps, ri) => {
    const games = [], rests = [];
    ps.forEach(([a, b]) => { if (a === null || b === null) rests.push({ white: a || b, black: null, result: "rest" }); else games.push({ white: a, black: b, result: null }); });
    return { round: ri + 1, pairings: [...games, ...rests].map((p, i) => ({ board: i + 1, ...p })) };
  });
}

/* ---------- shared table ---------- */
// link(id, name) returns HTML for the player name (panel passes nothing -> plain text)
export function standingsTable(players, rounds, S, upTo, link) {
  const rows = standings(players, rounds, S, upTo);
  const L = link || ((id, n) => esc(n));
  if (!rows.length) return '<div class="empty">No players yet.</div>';
  return `<div class="tbl-wrap"><table><thead><tr><th>Rk.</th><th>SNo</th><th>Name</th><th>Rtg</th><th>FED</th><th>Pts.</th><th>BH-1</th><th>BH</th><th>SB</th></tr></thead><tbody>` +
    rows.map(r => `<tr><td>${r.rank}</td><td>${r.p.sn}</td><td>${L(r.p.id, r.p.name)}</td><td>${r.p.rating}</td><td>${esc(r.p.fed || "IND")}</td><td><b>${fmtNum(r.p.score)}</b></td><td>${fmtNum(r.bc1)}</td><td>${fmtNum(r.bh)}</td><td>${fmtNum(r.sb)}</td></tr>`).join("") +
    `</tbody></table></div>`;
}
