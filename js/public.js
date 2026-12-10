// Public page: no login. Live tournament list, starting rank, pairings, standings, player search.
import { subscribeTournaments, subscribeTournament, subscribePlayers, subscribeRounds } from "./firestore-api.js";
import { esc, fmtRes, fmtNum, standingsTable, playerCardHTML, computeStats } from "./core.js";

const app = document.getElementById("app");
const tid = new URLSearchParams(location.search).get("t");
const statusText = t => t.status === "active" ? `Round ${t.round}/${t.rounds}` : t.status === "finished" ? "Finished" : "Not started";

if (!tid) listPage(); else tournamentPage(tid);

function listPage() {
  app.innerHTML = '<div class="card"><h2>Tournaments</h2><div id="list" class="empty">Loading…</div></div>';
  subscribeTournaments(list => {
    document.getElementById("list").className = "";
    document.getElementById("list").innerHTML = list.length
      ? list.map(t => `<a class="hist-item" href="?t=${t.id}"><div><div class="name">${esc(t.name)}</div><div class="sub">${esc(t.date)}${t.venue ? " · " + esc(t.venue) : ""} · ${t.rounds} rounds · Arbiter: ${esc(t.ownerName || "")}</div></div><span class="badge ${t.status === "active" ? "live" : ""}">${statusText(t)}</span></a>`).join("")
      : '<div class="empty">No tournaments yet.</div>';
  });
}

function tournamentPage(id) {
  let T = null, loaded = false, P = [], R = [], tab = "rank", rsel = null, q = "", pid = null;
  subscribeTournament(id, t => { T = t; loaded = true; draw(); });
  subscribePlayers(id, p => { P = p; draw(); });
  subscribeRounds(id, r => { R = r; draw(); });

  const nm = Object.fromEntries([]);
  const tabs = [["rank", "Starting rank"], ["pairings", "Pairings"], ["standings", "Standings"], ["search", "Find player"]];

  function draw() {
    if (!loaded) return;
    if (!T) { app.innerHTML = '<div class="card empty">Tournament not found. <a href="index.html">Back</a></div>'; return; }
    app.innerHTML = `
      <div class="card"><a href="index.html">← All tournaments</a>
        <h2 style="margin-top:10px;font-size:20px">${esc(T.name)}</h2>
        <div class="sub">${esc(T.date)}${T.venue ? " · " + esc(T.venue) : ""} · ${T.rounds} rounds · Arbiter: ${esc(T.ownerName || "")} · <span class="badge ${T.status === "active" ? "live" : ""}">${statusText(T)}</span></div>
      </div>
      <div class="tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? "active" : ""}">${l}</button>`).join("")}</div>
      <div class="card" id="body"></div>`;
    const body = document.getElementById("body");
    if (tab === "rank") body.innerHTML = rankHTML();
    else if (tab === "pairings") body.innerHTML = pairingsHTML();
    else if (tab === "standings") body.innerHTML = "<h2>Standings</h2>" + standingsTable(P, R);
    else { body.innerHTML = `<h2>Find your pairing &amp; points</h2><input id="q" placeholder="Type player name…" value="${esc(q)}"><div id="sres"></div>`; drawSearch(); }
  }

  function rankHTML() {
    const list = P.slice().sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name));
    if (!list.length) return '<div class="empty">No players registered yet.</div>';
    return `<h2>Starting rank (${list.length} players)</h2><div class="tbl-wrap"><table><thead><tr><th>No.</th><th>Name</th><th>Rtg</th></tr></thead><tbody>${list.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.name)}</td><td>${p.rating}</td></tr>`).join("")}</tbody></table></div>`;
  }

  function pairingsHTML() {
    if (!R.length) return '<div class="empty">Not paired yet.</div>';
    const cur = R.find(r => r.round === rsel) || R[R.length - 1];
    const m = computeStats(P, R);
    const n = i => (m[i] ? esc(m[i].name) : "—"), r = i => (m[i] ? m[i].rating : ""), s = i => (m[i] ? fmtNum(m[i].score) : "");
    return `<h2>Board pairings</h2><select id="rsel" style="max-width:200px">${R.map(x => `<option value="${x.round}" ${x.round === cur.round ? "selected" : ""}>Round ${x.round}</option>`).join("")}</select>
    <div class="tbl-wrap"><table><thead><tr><th>Bo.</th><th>White</th><th>Rtg</th><th>Pts</th><th>Result</th><th>Pts</th><th>Rtg</th><th>Black</th></tr></thead><tbody>` +
      cur.pairings.map(pr => pr.result === "bye"
        ? `<tr><td>${pr.board}</td><td>${n(pr.white)}</td><td>${r(pr.white)}</td><td>${s(pr.white)}</td><td>BYE</td><td></td><td></td><td></td></tr>`
        : `<tr><td>${pr.board}</td><td>${n(pr.white)}</td><td>${r(pr.white)}</td><td>${s(pr.white)}</td><td><b>${fmtRes(pr.result)}</b></td><td>${s(pr.black)}</td><td>${r(pr.black)}</td><td>${n(pr.black)}</td></tr>`).join("") +
      `</tbody></table></div>`;
  }

  function drawSearch() {
    const box = document.getElementById("sres"); if (!box) return;
    const ql = q.trim().toLowerCase();
    if (pid && P.find(p => p.id === pid)) { box.innerHTML = `<a href="#" id="back">← back to results</a>` + playerCardHTML(pid, P, R); return; }
    const hits = P.filter(p => !ql || p.name.toLowerCase().includes(ql)).sort((a, b) => a.name.localeCompare(b.name));
    box.innerHTML = hits.map(p => `<div class="plink" data-pid="${p.id}">${esc(p.name)} <span class="sub">Rtg ${p.rating}</span></div>`).join("") || '<div class="empty">No player found.</div>';
  }

  app.addEventListener("click", e => {
    const tb = e.target.closest("[data-tab]"); if (tb) { tab = tb.dataset.tab; pid = null; draw(); return; }
    const pl = e.target.closest("[data-pid]"); if (pl) { pid = pl.dataset.pid; drawSearch(); return; }
    if (e.target.id === "back") { e.preventDefault(); pid = null; drawSearch(); }
  });
  app.addEventListener("input", e => { if (e.target.id === "q") { q = e.target.value; pid = null; drawSearch(); } });
  app.addEventListener("change", e => { if (e.target.id === "rsel") { rsel = +e.target.value; draw(); } });
}
