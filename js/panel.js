// Admin + Arbiter panel: login, forgot password, create arbiters (admin), manage tournaments.
import { WHATSAPP } from "./firebase-config.js";
import { login, logout, resetPassword, onAuth, createArbiterAccount, friendlyError } from "./auth-api.js";
import * as api from "./firestore-api.js";
import { esc, toast, fmtRes, standingsTable, pairRound } from "./core.js";

const app = document.getElementById("app");
let me = null, profile = null, subs = [];
let T = null, P = [], R = [], tid = null, tab = "players";
const isAdmin = () => profile && profile.role === "admin";
const clearSubs = () => { subs.forEach(u => u()); subs = []; };
const waLink = msg => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(msg)}`;
const publicLink = id => location.href.replace(/panel\.html.*$/, "") + "index.html?t=" + id;

/* ---------------- auth flow ---------------- */
onAuth(async user => {
  clearSubs();
  if (!user) { me = null; profile = null; return renderLogin(); }
  try { profile = await api.getProfile(user.uid); } catch (e) { profile = null; }
  if (!profile || !profile.active) return renderBlocked(user);
  me = user; renderShell(); showHome();
});

function renderLogin() {
  app.innerHTML = `<div class="card" style="max-width:380px;margin:30px auto">
    <h2>Arbiter / Admin Login</h2>
    <label>Email</label><input id="em" type="email" autocomplete="username">
    <label>Password</label><input id="pw" type="password" autocomplete="current-password">
    <button class="btn" id="go" style="width:100%">Login</button>
    <p style="text-align:center;margin:14px 0 6px"><a href="#" id="fg">Forgot password?</a></p>
    <p class="sub" style="text-align:center;font-size:13px">New ID? <a target="_blank" rel="noopener" href="${waLink("Hello, I want a new Arbiter ID for the Chess Tournament Manager.")}">Contact on WhatsApp +91 7637047059</a></p>
  </div>`;
  const em = document.getElementById("em"), pw = document.getElementById("pw"), go = document.getElementById("go");
  const doLogin = async () => {
    go.disabled = true;
    try { await login(em.value.trim(), pw.value); } catch (e) { toast(friendlyError(e)); go.disabled = false; }
  };
  go.onclick = doLogin;
  pw.onkeydown = e => { if (e.key === "Enter") doLogin(); };
  document.getElementById("fg").onclick = async e => {
    e.preventDefault();
    const email = em.value.trim() || prompt("Enter your registered email:");
    if (!email) return;
    try { await resetPassword(email); toast("Reset link sent. Check inbox / spam."); } catch (err) { toast(friendlyError(err)); }
  };
}

function renderBlocked(user) {
  app.innerHTML = `<div class="card" style="max-width:420px;margin:30px auto;text-align:center">
    <h2>Account not active</h2>
    <p>Your login works, but this account is not activated (or has been disabled) by the admin.</p>
    <p><a class="btn" target="_blank" rel="noopener" href="${waLink("Hello, please activate my account: " + user.email)}">Contact on WhatsApp</a></p>
    <button class="btn secondary" id="lo">Logout</button></div>`;
  document.getElementById("lo").onclick = logout;
}

function renderShell() {
  app.innerHTML = `<div class="card" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
    <div><b>${esc(profile.name || profile.email)}</b> <span class="badge">${profile.role}</span></div>
    <div class="actions">
      <button class="btn secondary" data-a="home">Tournaments</button>
      ${isAdmin() ? '<button class="btn secondary" data-a="arbiters">Arbiters</button>' : ""}
      <button class="btn danger" data-a="logout">Logout</button>
    </div></div><div id="view"></div>`;
}
const view = () => document.getElementById("view");

/* ---------------- home: create + list tournaments ---------------- */
function showHome() {
  clearSubs(); tid = null;
  view().innerHTML = `<div class="card"><h2>Create Tournament</h2>
    <label>Tournament name</label><input id="tn" placeholder="e.g. 2nd Bokakhat Open 2026">
    <div class="row"><div><label>Date</label><input id="td" type="date"></div><div><label>Venue</label><input id="tv"></div><div><label>Total rounds</label><input id="tr" type="number" min="1" max="30" value="5"></div></div>
    <button class="btn" data-a="create-t">Create</button></div>
    <div class="card"><h2>${isAdmin() ? "All Tournaments" : "My Tournaments"}</h2><div id="tlist" class="empty">Loading…</div></div>`;
  subs.push(api.subscribeTournaments(list => {
    const mine = isAdmin() ? list : list.filter(t => t.ownerUid === me.uid);
    const box = document.getElementById("tlist"); if (!box) return;
    box.className = "";
    box.innerHTML = mine.length ? mine.map(t => `<div class="hist-item"><div><div class="name">${esc(t.name)}</div><div class="sub">${esc(t.date)} · ${t.rounds} rounds · ${t.status}${isAdmin() ? " · " + esc(t.ownerName || "") : ""}</div></div>
      <div class="actions"><button class="btn" data-a="open-t" data-id="${t.id}">Manage</button><button class="btn secondary" data-a="copy" data-id="${t.id}">Copy public link</button><button class="btn danger" data-a="del-t" data-id="${t.id}">Delete</button></div></div>`).join("") : '<div class="empty">No tournaments yet.</div>';
  }));
}

/* ---------------- admin: arbiters ---------------- */
function showArbiters() {
  clearSubs();
  view().innerHTML = `<div class="card"><h2>Create Arbiter Account</h2>
    <div class="row"><div><label>Name</label><input id="an"></div><div><label>Email</label><input id="ae" type="email"></div><div><label>Temporary password</label><input id="ap" type="text" placeholder="min 6 characters"></div></div>
    <button class="btn" data-a="add-arb">Create Arbiter</button>
    <p class="sub">Send the email and password to the arbiter on WhatsApp. They can change it with "Forgot password".</p></div>
    <div class="card"><h2>Arbiters</h2><div id="alist" class="empty">Loading…</div></div>`;
  subs.push(api.subscribeArbiters(list => {
    const box = document.getElementById("alist"); if (!box) return;
    box.className = "";
    box.innerHTML = list.length ? list.map(u => `<div class="hist-item"><div><div class="name">${esc(u.name)}</div><div class="sub">${esc(u.email)}</div></div>
      <div class="actions"><span class="badge ${u.active ? "live" : ""}">${u.active ? "Active" : "Disabled"}</span>
      <button class="btn secondary" data-a="toggle-arb" data-id="${u.id}" data-active="${u.active ? 1 : 0}">${u.active ? "Disable" : "Enable"}</button>
      <button class="btn secondary" data-a="reset-arb" data-email="${esc(u.email)}">Send reset link</button></div></div>`).join("") : '<div class="empty">No arbiters yet.</div>';
  }));
}

/* ---------------- tournament manager ---------------- */
function openTournament(id) {
  clearSubs(); tid = id; T = null; P = []; R = []; tab = "players";
  view().innerHTML = '<div id="tmain"><div class="empty">Loading…</div></div>';
  subs.push(api.subscribeTournament(id, t => { T = t; drawT(); }));
  subs.push(api.subscribePlayers(id, p => { P = p; drawT(); }));
  subs.push(api.subscribeRounds(id, r => { R = r; drawT(); }));
}

function drawT() {
  const box = document.getElementById("tmain"); if (!box || !tid) return;
  if (!T) { box.innerHTML = '<div class="card empty">Tournament not found.</div>'; return; }
  if (!isAdmin() && T.ownerUid !== me.uid) { box.innerHTML = '<div class="card empty">This is not your tournament.</div>'; return; }
  const tabs = [["players", "Players"], ["round", "Round"], ["standings", "Standings"]];
  box.innerHTML = `<div class="card"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px"><div><h2 style="margin:0">${esc(T.name)}</h2><div class="sub">${esc(T.date)} · ${T.rounds} rounds · ${T.status}${T.round ? " · Round " + T.round : ""}</div></div>
    <button class="btn secondary" data-a="copy" data-id="${T.id}">Copy public link</button></div></div>
    <div class="tabs">${tabs.map(([k, l]) => `<button data-a="tab" data-tab="${k}" class="${tab === k ? "active" : ""}">${l}</button>`).join("")}</div>
    <div id="tbody"></div>`;
  const b = document.getElementById("tbody");
  b.innerHTML = tab === "players" ? playersHTML() : tab === "round" ? roundHTML() : `<div class="card"><h2>Standings</h2>${standingsTable(P, R)}</div>`;
}

function playersHTML() {
  const setup = T.status === "setup";
  const list = P.slice().sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name));
  return (setup ? `<div class="card"><h2>Add Player</h2><div class="row"><div><input id="pn" placeholder="Name"></div><div><input id="pr" type="number" min="0" max="3000" placeholder="Rating (0-3000)"></div></div>
    <button class="btn" data-a="add-player">Add</button>
    <h2 style="margin-top:18px">Bulk add</h2><textarea id="bulk" rows="4" placeholder="One per line: Name, Rating&#10;Rahul Das, 1450&#10;Anita Boro, 0"></textarea>
    <button class="btn secondary" data-a="bulk-add">Add all</button></div>` : "") +
    `<div class="card"><h2>Players (${list.length})</h2>` + (list.length ? `<div class="tbl-wrap"><table><thead><tr><th>#</th><th>Name</th><th>Rating</th><th></th></tr></thead><tbody>` +
      list.map((p, i) => `<tr><td>${i + 1}</td><td><input data-edit="name" data-id="${p.id}" value="${esc(p.name)}"></td><td><input data-edit="rating" data-id="${p.id}" type="number" min="0" max="3000" value="${p.rating}" style="width:90px"></td><td>${setup ? `<button class="btn danger" data-a="rm-player" data-id="${p.id}">✕</button>` : ""}</td></tr>`).join("") +
      `</tbody></table></div>` : '<div class="empty">No players yet.</div>') +
    (setup && list.length >= 2 ? `<p><button class="btn" data-a="start">Start Tournament &amp; Pair Round 1</button></p>` : "") + `</div>`;
}

function roundHTML() {
  if (T.status === "setup" || !R.length) return '<div class="card empty">Start the tournament from the Players tab.</div>';
  const rd = R[R.length - 1], name = id => (P.find(p => p.id === id) || {}).name || "—", rt = id => (P.find(p => p.id === id) || {}).rating ?? "";
  const done = rd.pairings.every(p => p.result);
  const boards = rd.pairings.map(pr => pr.result === "bye"
    ? `<div class="board"><div class="bnum">${pr.board}</div><div class="side"><div class="name">${esc(name(pr.white))}</div><div class="sub">Bye (1 point)</div></div></div>`
    : `<div class="board"><div class="bnum">${pr.board}</div>
      <div class="side"><div class="name">⬜ ${esc(name(pr.white))}</div><div class="sub">Rating ${rt(pr.white)}</div></div>
      <div class="side"><div class="name">⬛ ${esc(name(pr.black))}</div><div class="sub">Rating ${rt(pr.black)}</div></div>
      <div class="res-grp">${[["1-0", "1-0"], ["½-½", "0.5-0.5"], ["0-1", "0-1"]].map(([l, v]) => `<button class="res-btn ${pr.result === v ? "sel" : ""}" data-a="res" data-board="${pr.board}" data-val="${v}">${l}</button>`).join("")}</div></div>`).join("");
  let action;
  if (T.status === "finished") action = '<span class="badge live">Tournament finished</span>';
  else if (rd.round < T.rounds) action = `<button class="btn" data-a="next" ${done ? "" : "disabled"}>Pair Next Round</button>${done ? "" : ' <span class="sub">Enter all results to continue.</span>'}`;
  else action = `<button class="btn" data-a="finish" ${done ? "" : "disabled"}>Finish Tournament</button>${done ? "" : ' <span class="sub">Enter all results to finish.</span>'}`;
  return `<div class="card"><h2>Round ${rd.round} of ${T.rounds}</h2>${boards}</div><div class="card">${action}</div>`;
}

/* ---------------- actions ---------------- */
async function run(fn, okMsg) {
  try { await fn(); if (okMsg) toast(okMsg); } catch (e) { toast(friendlyError(e)); }
}

app.addEventListener("click", async e => {
  const el = e.target.closest("[data-a]"); if (!el) return;
  const a = el.dataset.a, id = el.dataset.id, val = s => (document.getElementById(s) || {}).value || "";
  switch (a) {
    case "home": return showHome();
    case "arbiters": return showArbiters();
    case "logout": return logout();
    case "tab": tab = el.dataset.tab; return drawT();
    case "copy": return navigator.clipboard.writeText(publicLink(id)).then(() => toast("Public link copied"), () => prompt("Copy this link:", publicLink(id)));
    case "open-t": return openTournament(id);
    case "create-t": {
      const name = val("tn").trim(); if (!name) return toast("Enter a tournament name");
      return run(async () => {
        const nid = await api.createTournament({ name, date: val("td") || new Date().toISOString().slice(0, 10), venue: val("tv").trim(), rounds: Math.max(1, +val("tr") || 5), round: 0, status: "setup", ownerUid: me.uid, ownerName: profile.name || profile.email });
        openTournament(nid);
      });
    }
    case "del-t": if (confirm("Delete this tournament and all its data?")) return run(() => api.deleteTournament(id), "Deleted"); return;
    case "add-arb": {
      const name = val("an").trim(), email = val("ae").trim(), pw = val("ap");
      if (!name || !email || pw.length < 6) return toast("Fill name, email and a password of 6+ characters");
      el.disabled = true;
      await run(async () => { await createArbiterAccount(email, pw, name); showArbiters(); }, "Arbiter created. Share the ID and password on WhatsApp.");
      el.disabled = false; return;
    }
    case "toggle-arb": return run(() => api.setUserActive(id, el.dataset.active !== "1"));
    case "reset-arb": return run(() => resetPassword(el.dataset.email), "Reset link sent");
    case "add-player": {
      const n = val("pn").trim(); if (!n) return toast("Enter a name");
      return run(() => api.addPlayer(tid, n, Math.max(0, Math.min(3000, +val("pr") || 0))));
    }
    case "bulk-add": {
      const list = val("bulk").split("\n").map(l => l.trim()).filter(Boolean).map(l => {
        const i = l.lastIndexOf(","); const hasR = i > -1 && !isNaN(+l.slice(i + 1));
        return { name: (hasR ? l.slice(0, i) : l).trim(), rating: hasR ? Math.max(0, Math.min(3000, +l.slice(i + 1))) : 0 };
      });
      if (!list.length) return toast("Nothing to add");
      return run(() => api.addPlayersBulk(tid, list), list.length + " players added");
    }
    case "rm-player": return run(() => api.removePlayer(tid, id));
    case "start": return run(async () => {
      await api.saveRound(tid, 1, pairRound(P, []));
      await api.updateTournament(tid, { status: "active", round: 1 });
      tab = "round"; drawT();
    });
    case "res": {
      const rd = R[R.length - 1], board = +el.dataset.board, v = el.dataset.val;
      const pairings = rd.pairings.map(p => p.board === board ? { ...p, result: p.result === v ? null : v } : p);
      return run(() => api.saveRound(tid, rd.round, pairings));
    }
    case "next": return run(async () => {
      const n = T.round + 1;
      await api.saveRound(tid, n, pairRound(P, R));
      await api.updateTournament(tid, { round: n });
    });
    case "finish": if (confirm("Finish tournament?")) return run(() => api.updateTournament(tid, { status: "finished" }), "Tournament finished"); return;
  }
});

// inline edits of player name / rating
app.addEventListener("change", e => {
  const f = e.target.dataset.edit; if (!f) return;
  const v = f === "rating" ? Math.max(0, Math.min(3000, +e.target.value || 0)) : e.target.value.trim();
  if (f === "name" && !v) return;
  run(() => api.updatePlayer(tid, e.target.dataset.id, { [f]: v }));
});
