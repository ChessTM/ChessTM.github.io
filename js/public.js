// Public page (no login): tournament list + chess-results.com style tournament view.
import { subscribeTournaments, subscribeTournament, subscribePlayers, subscribeRounds } from "./firestore-api.js";
import { esc, fmtNum, fmtRes, fmtPts, SYSTEMS, settingsOf, pointsLabel, byeLabel, computeStats, standings, perfRating, standingsTable } from "./core.js";

const app = document.getElementById("app");
const tid = new URLSearchParams(location.search).get("t");
const statusText = t => t.status === "active" ? `Round ${t.round}/${t.rounds}` : t.status === "finished" ? "Finished" : "Not started";

if (!tid) listPage(); else tournamentPage(tid);

function listPage() {
  app.innerHTML = '<div class="card"><h2>Tournaments</h2><div id="list" class="empty">Loading…</div></div>';
  subscribeTournaments(list => {
    const box = document.getElementById("list"); box.className = "";
    box.innerHTML = list.length
      ? list.map(t => `<a class="hist-item" href="?t=${t.id}"><div><div class="name">${esc(t.name)}</div><div class="sub">${esc(t.date)}${t.venue ? " · " + esc(t.venue) : ""} · ${esc(SYSTEMS[t.system] || "Swiss")} · Arbiter: ${esc(t.ownerName || "")}</div></div><span class="badge ${t.status === "active" ? "live" : ""}">${statusText(t)}</span></a>`).join("")
      : '<div class="empty">No tournaments yet.</div>';
  });
}

function tournamentPage(id) {
  let T = null, loaded = false, P = [], R = [], q = "";
  subscribeTournament(id, t => { T = t; loaded = true; draw(); });
  subscribePlayers(id, p => { P = p; draw(); });
  subscribeRounds(id, r => { R = r; draw(); });

  const href = o => "?" + new URLSearchParams({ t: id, ...o }).toString();
  const nav = (o, text, bold) => `<a href="${href(o)}" data-nav>${bold ? "<b>" + text + "</b>" : text}</a>`;

  function draw() {
    if (!loaded) return;
    if (!T) { app.innerHTML = '<div class="card empty">Tournament not found. <a href="index.html">Back</a></div>'; return; }
    const hadFocus = document.activeElement && document.activeElement.id === "q";
    const S = settingsOf(T), a = new URLSearchParams(location.search);
    const m = computeStats(P, R, S);
    const st = standings(P, R, S);
    const rankOf = Object.fromEntries(st.map(r => [r.p.id, r.rank]));
    const latest = R.length ? R[R.length - 1].round : 0;
    const v = a.get("v") || (latest ? "pair" : "rank");
    const n = +a.get("n") || latest;
    // rounds fully played one after another
    let done = 0; for (const r of R) { if (r.pairings.every(p => p.result)) done = r.round; else break; }
    const pl = (pid, cls) => m[pid] ? `<a href="${href({ v: "player", p: pid })}" data-nav>${esc(m[pid].name)}</a>` : "—";

    const pairLinks = R.map(r => nav({ v: "pair", n: r.round }, `Rd.${r.round}${r.round === latest ? "/" + T.rounds : ""}`, v === "pair" && n === r.round)).join(", ");
    const notPaired = R.length < T.rounds || !R.length ? (R.length ? ", " : "") + "not paired" : "";
    const rankLinks = Array.from({ length: done }, (_, i) => nav({ v: "after", n: i + 1 }, `Rd.${i + 1}`, v === "after" && n === i + 1)).join(", ") || "—";
    const upd = T.updatedAt && T.updatedAt.toDate ? T.updatedAt.toDate().toLocaleString("en-GB").replace(",", "") : "";

    app.innerHTML = `
      <div class="card"><a href="index.html">← All tournaments</a>
        <h1 class="ttitle">${esc(T.name)}</h1>
        <div class="sub">${upd ? "Last update " + upd + ", " : ""}Creator: ${esc(T.ownerName || "")}</div>
        <table class="info">
          <tr><th>Parameters</th><td>${nav({ v: "details" }, "Show tournament details")}</td></tr>
          <tr><th>Lists</th><td>${nav({ v: "rank" }, "Starting rank", v === "rank")}, ${nav({ v: "alpha" }, "Alphabetical list", v === "alpha")}, ${nav({ v: "cross", x: "start" }, "Starting rank crosstable", v === "cross" && a.get("x") === "start")}${done ? ", " + nav({ v: "cross", x: "final" }, `Final Ranking crosstable after ${done} Round${done > 1 ? "s" : ""}`, v === "cross" && a.get("x") === "final") : ""}</td></tr>
          <tr><th>Board Pairings</th><td>${pairLinks}${notPaired}</td></tr>
          <tr><th>Ranking list after</th><td>${rankLinks}</td></tr>
        </table>
      </div>
      <div class="card" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><label style="margin:0">Search for player</label><input id="q" placeholder="Type a name…" value="${esc(q)}" style="flex:1;min-width:160px;margin:0"></div>
      <div class="card" id="body"></div>`;

    const body = document.getElementById("body");
    const table = (head, rows) => `<div class="tbl-wrap"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
    const seed = Object.values(m).sort((x, y) => x.sn - y.sn);

    if (q.trim()) {
      const ql = q.trim().toLowerCase();
      const hits = seed.filter(p => p.name.toLowerCase().includes(ql));
      body.innerHTML = `<h2>Search results</h2>` + (hits.length ? table(["SNo", "Name", "Rtg", "FED"], hits.map(p => `<tr><td>${p.sn}</td><td>${pl(p.id)}</td><td>${p.rating}</td><td>${esc(p.fed || "IND")}</td></tr>`)) : '<div class="empty">No player found.</div>');
    } else if (v === "details") {
      const row = (k, val) => `<tr><th>${k}</th><td>${val}</td></tr>`;
      body.innerHTML = `<h2>Tournament details</h2><table class="info">${row("Name", esc(T.name))}${row("Date", esc(T.date))}${row("Venue", esc(T.venue || "—"))}${row("Play system", esc(SYSTEMS[T.system] || "Swiss"))}${row("Points for game", pointsLabel(T))}${row("Bye value", byeLabel(T))}${row("Rounds", T.rounds || "auto")}${row("Players", P.length)}${row("Arbiter", esc(T.ownerName || ""))}</table>`;
    } else if (v === "rank") {
      body.innerHTML = `<h2>Starting rank</h2>` + (seed.length ? table(["No.", "Name", "FED", "Rtg", "Club/City"], seed.map(p => `<tr><td>${p.sn}</td><td>${pl(p.id)}</td><td>${esc(p.fed || "IND")}</td><td>${p.rating}</td><td>${esc(p.club || "")}</td></tr>`)) : '<div class="empty">No players registered yet.</div>');
    } else if (v === "alpha") {
      const list = seed.slice().sort((x, y) => x.name.localeCompare(y.name));
      body.innerHTML = `<h2>Alphabetical list</h2>` + (list.length ? table(["Name", "SNo", "FED", "Rtg", "Club/City"], list.map(p => `<tr><td>${pl(p.id)}</td><td>${p.sn}</td><td>${esc(p.fed || "IND")}</td><td>${p.rating}</td><td>${esc(p.club || "")}</td></tr>`)) : '<div class="empty">No players yet.</div>');
    } else if (v === "pair") {
      const rd = R.find(r => r.round === n) || R[R.length - 1];
      if (!rd) { body.innerHTML = '<div class="empty">Not paired yet.</div>'; }
      else {
        const pre = computeStats(P, R.filter(r => r.round < rd.round), S);
        const pt = id => pre[id] ? fmtNum(pre[id].score) : "";
        body.innerHTML = `<h2>Board Pairings Round ${rd.round}/${T.rounds}</h2>` + table(["Bo.", "No.", "White", "Rtg", "Pts.", "Result", "Pts.", "Black", "Rtg", "No."], rd.pairings.map(pr =>
          pr.black ? `<tr><td>${pr.board}</td><td>${m[pr.white].sn}</td><td>${pl(pr.white)}</td><td>${m[pr.white].rating}</td><td>${pt(pr.white)}</td><td><b>${fmtRes(pr.result)}</b></td><td>${pt(pr.black)}</td><td>${pl(pr.black)}</td><td>${m[pr.black].rating}</td><td>${m[pr.black].sn}</td></tr>`
            : `<tr><td>${pr.board}</td><td>${m[pr.white] ? m[pr.white].sn : ""}</td><td>${pl(pr.white)}</td><td>${m[pr.white] ? m[pr.white].rating : ""}</td><td>${pt(pr.white)}</td><td><b>${fmtRes(pr.result)}</b></td><td></td><td></td><td></td><td></td></tr>`));
      }
    } else if (v === "after") {
      body.innerHTML = `<h2>Ranking list after round ${n}</h2>` + standingsTable(P, R, S, n, pl);
    } else if (v === "cross") {
      const final = a.get("x") === "final";
      const order = final ? standings(P, R, S, done).map(r => m[r.p.id]) : seed;
      const rows = order.map((p, i) => {
        const cells = R.map(rd => {
          const r = p.rows.find(x => x.round === rd.round);
          if (!r) return "<td></td>";
          if (r.kind === "bye") return `<td>bye</td>`;
          if (r.kind === "rest") return `<td>–</td>`;
          return `<td>${m[r.vs].sn}${r.color}${fmtPts(r.res)}</td>`;
        }).join("");
        return `<tr><td>${final ? i + 1 : rankOf[p.id]}</td><td>${p.sn}</td><td>${pl(p.id)}</td><td>${p.rating}</td><td><b>${fmtNum(p.score)}</b></td>${cells}</tr>`;
      });
      body.innerHTML = `<h2>${final ? `Final Ranking crosstable after ${done} Rounds` : "Starting rank crosstable"}</h2>` + (rows.length ? table(["Rk.", "SNo", "Name", "Rtg", "Pts.", ...R.map(r => "Rd." + r.round)], rows) : '<div class="empty">No players yet.</div>');
    } else if (v === "player") {
      const p = m[a.get("p")];
      if (!p) { body.innerHTML = '<div class="empty">Player not found.</div>'; }
      else {
        const info = (k, val) => `<tr><th>${k}</th><td>${val}</td></tr>`;
        const sq = c => c === "w" ? '<span class="sq w"></span>' : c === "b" ? '<span class="sq b"></span>' : "";
        const rows = p.rows.slice().sort((x, y) => x.round - y.round).map(r => {
          const o = r.vs ? m[r.vs] : null;
          if (!o) return `<tr><td>${r.round}</td><td>${r.board}</td><td></td><td>${r.kind === "bye" ? "bye" : "rest"}</td><td></td><td></td><td></td><td>${r.kind === "bye" ? fmtNum(r.pts) : ""}</td></tr>`;
          return `<tr><td>${r.round}</td><td>${r.board}</td><td>${o.sn}</td><td>${pl(o.id)}</td><td>${o.rating}</td><td>${esc(o.fed || "IND")}</td><td>${fmtNum(o.score)}</td><td>${sq(r.color)} ${fmtPts(r.res)}</td></tr>`;
        });
        body.innerHTML = `<h2>Player info</h2><table class="info">${info("Name", esc(p.name))}${info("Starting rank", p.sn)}${info("Rating", p.rating)}${info("Performance rating", perfRating(p, m) || "—")}${info("Points", fmtNum(p.score))}${info("Rank", rankOf[p.id])}${info("Federation", esc(p.fed || "IND"))}${info("Club/City", esc(p.club || "—"))}</table>
          <div style="height:12px"></div>` + (rows.length ? table(["Rd.", "Bo.", "SNo", "Name", "Rtg", "FED", "Pts.", "Res."], rows) : '<div class="empty">No games yet.</div>');
      }
    }
    if (hadFocus) { const i = document.getElementById("q"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  }

  app.addEventListener("click", e => {
    const a = e.target.closest("a[data-nav]"); if (!a) return;
    e.preventDefault(); history.pushState(null, "", a.getAttribute("href")); q = ""; draw(); window.scrollTo(0, 0);
  });
  app.addEventListener("input", e => { if (e.target.id === "q") { q = e.target.value; draw(); } });
  window.addEventListener("popstate", () => { q = ""; draw(); });
}
