// Pure logic (no Firebase): Swiss pairing, scores, tie-breaks, shared HTML helpers.

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const fmtNum = n => (n % 1 ? n.toFixed(1) : String(n));
export const fmtRes = r => r === "0.5-0.5" ? "½-½" : r === "bye" ? "BYE" : (r || "–");

export function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2200);
}

/* ---- scores from rounds ---- */
export function computeStats(players, rounds) {
  const m = {};
  players.forEach(p => m[p.id] = { ...p, score: 0, opps: [], colors: [], hasBye: false, results: [] });
  rounds.forEach(rd => rd.pairings.forEach(pr => {
    const w = m[pr.white], b = pr.black ? m[pr.black] : null;
    if (pr.result === "bye") { if (w) { w.score += 1; w.hasBye = true; w.results.push({ round: rd.round, board: pr.board, vs: null, color: "-", score: 1 }); } return; }
    if (!pr.result || !w || !b) return;
    const [ws, bs] = pr.result === "1-0" ? [1, 0] : pr.result === "0-1" ? [0, 1] : [0.5, 0.5];
    w.score += ws; b.score += bs;
    w.colors.push("w"); b.colors.push("b");
    w.opps.push(b.id); b.opps.push(w.id);
    w.results.push({ round: rd.round, board: pr.board, vs: b.id, color: "w", score: ws });
    b.results.push({ round: rd.round, board: pr.board, vs: w.id, color: "b", score: bs });
  }));
  return m;
}

export function standings(players, rounds) {
  const m = computeStats(players, rounds);
  const sc = id => (m[id] ? m[id].score : 0);
  return Object.values(m).map(p => {
    const os = p.opps.map(sc).sort((a, b) => a - b);
    const bh = os.reduce((s, x) => s + x, 0);
    const bc1 = os.length ? bh - os[0] : 0;
    let sb = 0;
    p.results.forEach(r => { if (!r.vs) return; if (r.score === 1) sb += sc(r.vs); else if (r.score === 0.5) sb += sc(r.vs) / 2; });
    return { p, bc1, bh, sb };
  }).sort((a, b) => b.p.score - a.p.score || b.bc1 - a.bc1 || b.bh - a.bh || b.sb - a.sb || b.p.rating - a.p.rating);
}

/* ---- Swiss pairing (avoids rematches with backtracking, lowest player gets the bye) ---- */
function giveColors(a, b) {
  const bal = p => p.colors.reduce((s, c) => s + (c === "w" ? 1 : -1), 0);
  const ba = bal(a), bb = bal(b);
  if (ba < bb) return [a, b];
  if (bb < ba) return [b, a];
  const la = a.colors[a.colors.length - 1], lb = b.colors[b.colors.length - 1];
  if (la === "w" && lb !== "w") return [b, a];
  if (lb === "w" && la !== "w") return [a, b];
  return a.rating >= b.rating ? [a, b] : [b, a];
}

export function pairRound(players, rounds) {
  const m = computeStats(players, rounds);
  const list = Object.values(m).sort((a, b) => b.score - a.score || b.rating - a.rating || a.name.localeCompare(b.name));
  let bye = null;
  if (list.length % 2) {
    for (let i = list.length - 1; i >= 0; i--) if (!list[i].hasBye) { bye = list.splice(i, 1)[0]; break; }
    if (!bye) bye = list.pop();
  }
  let steps = 0;
  const solve = (arr, allowRematch) => {
    if (!arr.length) return [];
    if (++steps > 50000) return null;
    const a = arr[0];
    for (let i = 1; i < arr.length; i++) {
      const b = arr[i];
      if (!allowRematch && a.opps.includes(b.id)) continue;
      const rest = solve(arr.filter((_, k) => k !== 0 && k !== i), allowRematch);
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

/* ---- shared HTML ---- */
export function standingsTable(players, rounds) {
  const rows = standings(players, rounds);
  if (!rows.length) return '<div class="empty">No players yet.</div>';
  return `<div class="tbl-wrap"><table><thead><tr><th>#</th><th>Name</th><th>Rtg</th><th>Pts</th><th>BH-1</th><th>BH</th><th>SB</th></tr></thead><tbody>` +
    rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.p.name)}</td><td>${r.p.rating}</td><td><b>${fmtNum(r.p.score)}</b></td><td>${fmtNum(r.bc1)}</td><td>${fmtNum(r.bh)}</td><td>${fmtNum(r.sb)}</td></tr>`).join("") +
    `</tbody></table></div>`;
}

export function playerCardHTML(pid, players, rounds) {
  const m = computeStats(players, rounds), p = m[pid];
  if (!p) return "";
  const rows = p.results.sort((a, b) => a.round - b.round).map(r => {
    const o = r.vs ? m[r.vs] : null;
    return `<tr><td>${r.round}</td><td>${r.board}</td><td>${r.color === "w" ? "White" : r.color === "b" ? "Black" : "–"}</td><td>${o ? esc(o.name) : "BYE"}</td><td>${o ? o.rating : ""}</td><td>${fmtNum(r.score)}</td></tr>`;
  }).join("");
  // current round pairing (not yet played)
  let pending = "";
  rounds.forEach(rd => rd.pairings.forEach(pr => {
    if (pr.result || (pr.white !== pid && pr.black !== pid)) return;
    const oid = pr.white === pid ? pr.black : pr.white, o = m[oid];
    pending += `<tr><td>${rd.round}</td><td>${pr.board}</td><td>${pr.white === pid ? "White" : "Black"}</td><td>${o ? esc(o.name) : ""}</td><td>${o ? o.rating : ""}</td><td>playing…</td></tr>`;
  }));
  return `<h2>${esc(p.name)} <span class="badge">Rtg ${p.rating}</span> <span class="badge">${fmtNum(p.score)} pts</span></h2>
  <div class="tbl-wrap"><table><thead><tr><th>Rd</th><th>Bo</th><th>Colour</th><th>Opponent</th><th>Rtg</th><th>Pts</th></tr></thead><tbody>${rows}${pending}</tbody></table></div>`;
}
