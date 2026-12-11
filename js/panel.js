// Admin + Arbiter panel: login, forgot password, arbiters (admin), tournaments, saved players.
import { WHATSAPP } from "./firebase-config.js";
import { login, logout, resetPassword, onAuth, createArbiterAccount, friendlyError } from "./auth-api.js";
import * as api from "./firestore-api.js";
import { esc, toast, SYSTEMS, isRR, settingsOf, computeStats, standingsTable, pairRound, roundRobin } from "./core.js";

const app = document.getElementById("app");
let me = null, profile = null, subs = [], savedSub = null;
let T = null, P = [], R = [], tid = null, tab = "players", rsel = null;
let saved = [], sel = new Set(), savedQ = "";
const isAdmin = () => profile && profile.role === "admin";
const clearSubs = () => { subs.forEach(u => u()); subs = []; };
const waLink = msg => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(msg)}`;
const publicLink = id => location.href.replace(/panel\.html.*$/, "") + "index.html?t=" + id;
const byName = (a, b) => a.name.localeCompare(b.name);

/* ---------------- auth flow ---------------- */
onAuth(async user => {
  clearSubs(); if (savedSub) { savedSub(); savedSub = null; } saved = []; sel.clear();
  if (!user) { me = null; profile = null; return renderLogin(); }
  try { profile = await api.getProfile(user.uid); } catch (e) { profile = null; }
  if (!profile || !profile.active) return renderBlocked(user);
  me = user;
  savedSub = api.subscribeSavedPlayers(me.uid, l => { saved = l; drawSaved(); });
  renderShell(); showHome();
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
  const doLogin = async () => { go.disabled = true; try { await login(em.value.trim(), pw.value); } catch (e) { toast(friendlyError(e)); go.disabled = false; } };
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

/* ---------------- home ---------------- */
function showHome() {
  clearSubs(); tid = null;
  const opts = Object.entries(SYSTEMS).map(([k, l]) => `<option value="${k}">${l}</option>`).join("");
  view().innerHTML = `<div class="card"><h2>Create Tournament</h2>
    <label>Tournament name</label><input id="tn" placeholder="e.g. 2nd Bokakhat Open 2026">
    <div class="row"><div><label>Date</label><input id="td" type="date"></div><div><label>Venue</label><input id="tv"></div></div>
    <label>Play System</label><select id="ts">${opts}</select>
    <div class="row"><div><label>Points for Game</label><select id="tp"><option value="std">1-0, 0-1, 0.5-0.5</option><option value="foot">3-0, 0-3, 1-1</option></select></div>
    <div><label>Bye Value</label><select id="tb"><option value="win">Win</option><option value="draw">Draw</option><option value="zero">Zero</option></select></div>
    <div id="rwrap"><label>Total Rounds</label><input id="tr" type="number" min="1" max="30" value="6"></div></div>
    <p class="sub" id="rrnote" style="display:none">Round robin: number of rounds is set automatically when you start.</p>
    <button class="btn" data-a="create-t">Create</button></div>
    <div class="card"><h2>${isAdmin() ? "All Tournaments" : "My Tournaments"}</h2><div id="tlist" class="empty">Loading…</div></div>`;
  subs.push(api.subscribeTournaments(list => {
    const mine = isAdmin() ? list : list.filter(t => t.ownerUid === me.uid);
    const box = document.getElementById("tlist"); if (!box) return;
    box.className = "";
    box.innerHTML = mine.length ? mine.map(t => `<div class="hist-item"><div><div class="name">${esc(t.name)}</div><div class="sub">${esc(t.date)} · ${esc(SYSTEMS[t.system] || "Swiss")} · ${t.status}${isAdmin() ? " · " + esc(t.ownerName || "") : ""}</div></div>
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
  clearSubs(); tid = id; T = null; P = []; R = []; tab = "players"; rsel = null; sel.clear();
  view().innerHTML = '<div id="tmain"><div class="empty">Loading…</div></div>';
  subs.push(api.subscribeTournament(id, t => { T = t; drawT(); }));
  subs.push(api.subscribePlayers(id, p => { P = p; drawT(); }));
  subs.push(api.subscribeRounds(id, r => { R = r; drawT(); }));
}

function drawT() {
  const box = document.getElementById("tmain"); if (!box || !tid) return;
  if (!T) { box.innerHTML = '<div class="card empty">Tournament not found.</div>'; return; }
  if (!isAdmin() && T.ownerUid !== me.uid) { box.innerHTML = '<div class="card empty">This is not your tournament.</div>'; return; }
  const tabs = [["players", "Players"], ["round", "Rounds"], ["standings", "Standings"]];
  box.innerHTML = `<div class="card"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px"><div><h2 style="margin:0">${esc(T.name)}</h2><div class="sub">${esc(T.date)} · ${esc(SYSTEMS[T.system] || "Swiss")} · ${T.rounds || "auto"} rounds · ${T.status}</div></div>
    <button class="btn secondary" data-a="copy" data-id="${T.id}">Copy public link</button></div></div>
    <div class="tabs">${tabs.map(([k, l]) => `<button data-a="tab" data-tab="${k}" class="${tab === k ? "active" : ""}">${l}</button>`).join("")}</div>
    <div id="tbody"></div>`;
  const b = document.getElementById("tbody"), S = settingsOf(T);
  b.innerHTML = tab === "players" ? playersHTML() : tab === "round" ? roundHTML(S) : `<div class="card"><h2>Standings</h2>${standingsTable(P, R, S)}</div>`;
  if (tab === "players") drawSaved();
}

function playersHTML() {
  const setup = T.status === "setup";
  const list = P.slice().sort((a, b) => b.rating - a.rating || byName(a, b));
  return (setup ? `<div class="card"><h2>Add Player</h2>
    <div class="row"><div><input id="pn" placeholder="Name"></div><div><input id="pr" type="number" min="0" max="3000" placeholder="Rating (0-3000)"></div><div><input id="pc" placeholder="Club / City"></div></div>
    <label class="chk"><input type="checkbox" id="psave" checked> Also save to my player list</label>
    <button class="btn" data-a="add-player">Add</button>
    <h2 style="margin-top:18px">Bulk add</h2><textarea id="bulk" rows="4" placeholder="One per line: Name, Rating, Club&#10;Rahul Das, 1450, Guwahati&#10;Anita Boro, 0"></textarea>
    <label class="chk"><input type="checkbox" id="bsave" checked> Also save to my player list</label>
    <button class="btn secondary" data-a="bulk-add">Add all</button></div>
    <div class="card"><h2>My saved players</h2>
    <input id="sq" placeholder="Search my saved players…" value="${esc(savedQ)}">
    <div class="actions" style="margin-bottom:8px"><button class="btn" data-a="add-selected">Add selected to tournament</button><button class="btn secondary" data-a="sel-all">Select all</button><button class="btn secondary" data-a="save-all">Save this tournament's players to my list</button></div>
    <div id="savedrows"></div></div>` : "") +
    `<div class="card"><h2>Players (${list.length})</h2>` + (list.length ? `<div class="tbl-wrap"><table><thead><tr><th>#</th><th>Name</th><th>Rating</th><th>Club/City</th><th></th></tr></thead><tbody>` +
      list.map((p, i) => `<tr><td>${i + 1}</td><td><input data-edit="name" data-id="${p.id}" value="${esc(p.name)}"></td><td><input data-edit="rating" data-id="${p.id}" type="number" min="0" max="3000" value="${p.rating}" style="width:90px"></td><td><input data-edit="club" data-id="${p.id}" value="${esc(p.club || "")}"></td><td>${setup ? `<button class="btn danger" data-a="rm-player" data-id="${p.id}">✕</button>` : ""}</td></tr>`).join("") +
      `</tbody></table></div>` : '<div class="empty">No players yet.</div>') +
    (setup && list.length >= 2 ? `<p><button class="btn" data-a="start">Start Tournament &amp; ${isRR(T) ? "Create All Rounds" : "Pair Round 1"}</button></p>` : "") + `</div>`;
}

function drawSaved() {
  const box = document.getElementById("savedrows"); if (!box) return;
  const have = new Set(P.map(p => p.name.trim().toLowerCase()));
  const ql = savedQ.trim().toLowerCase();
  const list = saved.filter(s => !ql || s.name.toLowerCase().includes(ql)).sort(byName);
  box.innerHTML = list.length ? list.map(s => {
    const added = have.has(s.name.trim().toLowerCase());
    return `<div class="hist-item" style="padding:6px 0"><label class="chk" style="margin:0"><input type="checkbox" data-sel="${s.id}" ${sel.has(s.id) ? "checked" : ""} ${added ? "disabled" : ""}> ${esc(s.name)} <span class="sub">Rtg ${s.rating}${s.club ? " · " + esc(s.club) : ""}${added ? " · already added" : ""}</span></label><button class="btn danger" data-a="del-saved" data-id="${s.id}">✕</button></div>`;
  }).join("") : '<div class="empty">No saved players yet. Tick "Also save to my player list" when adding players.</div>';
}

function curRound() {
  if (!R.length) return null;
  const pick = rsel && R.find(r => r.round === rsel);
  if (pick) return pick;
  if (isRR(T)) return R.find(r => !r.pairings.every(p => p.result)) || R[R.length - 1];
  return R[R.length - 1];
}

function roundHTML(S) {
  if (T.status === "setup" || !R.length) return '<div class="card empty">Start the tournament from the Players tab.</div>';
  const rd = curRound(), m = computeStats(P, R, S);
  const nm = id => m[id] ? `${m[id].sn}. ${esc(m[id].name)}` : "—", rt = id => m[id] ? m[id].rating : "";
  const allDone = R.every(r => r.pairings.every(p => p.result));
  const last = R[R.length - 1], lastDone = last.pairings.every(p => p.result);
  const boards = rd.pairings.map(pr => pr.black
    ? `<div class="board"><div class="bnum">${pr.board}</div>
      <div class="side"><div class="name"><span class="sq w"></span> ${nm(pr.white)}</div><div class="sub">Rating ${rt(pr.white)}</div></div>
      <div class="side"><div class="name"><span class="sq b"></span> ${nm(pr.black)}</div><div class="sub">Rating ${rt(pr.black)}</div></div>
      <div class="res-grp">${[["1-0", "1-0"], ["½-½", "0.5-0.5"], ["0-1", "0-1"]].map(([l, v]) => `<button class="res-btn ${pr.result === v ? "sel" : ""}" data-a="res" data-round="${rd.round}" data-board="${pr.board}" data-val="${v}">${l}</button>`).join("")}</div></div>`
    : `<div class="board"><div class="bnum">${pr.board}</div><div class="side"><div class="name">${nm(pr.white)}</div><div class="sub">${pr.result === "bye" ? "Bye" : "Rest (no game)"}</div></div></div>`).join("");
  let action;
  if (T.status === "finished") action = '<span class="badge live">Tournament finished</span>';
  else if (isRR(T)) action = `<button class="btn" data-a="finish" ${allDone ? "" : "disabled"}>Finish Tournament</button>${allDone ? "" : ' <span class="sub">Enter all results to finish.</span>'}`;
  else if (last.round < T.rounds) action = `<button class="btn" data-a="next" ${lastDone ? "" : "disabled"}>Pair Next Round</button>${lastDone ? "" : ' <span class="sub">Enter all results to continue.</span>'}`;
  else action = `<button class="btn" data-a="finish" ${lastDone ? "" : "disabled"}>Finish Tournament</button>${lastDone ? "" : ' <span class="sub">Enter all results to finish.</span>'}`;
  const canRepair = !isRR(T) && T.status === "active" && rd.round === last.round && last.pairings.every(p => !p.result || p.result === "bye");
  return `<div class="card"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:8px"><h2 style="margin:0">Round ${rd.round} of ${T.rounds}</h2>
    <select id="rsel" style="width:auto;margin:0">${R.map(r => `<option value="${r.round}" ${r.round === rd.round ? "selected" : ""}>Round ${r.round}</option>`).join("")}</select></div>${boards}</div>
    <div class="card">${action}${canRepair ? ' <button class="btn secondary" data-a="repair">Re-pair this round</button>' : ""}</div>`;
}

/* ---------------- actions ---------------- */
async function run(fn, okMsg) { try { await fn(); if (okMsg) toast(okMsg); } catch (e) { toast(friendlyError(e)); } }
const playerObjs = list => list.map(p => ({ name: p.name, rating: p.rating, club: p.club, fed: p.fed }));

app.addEventListener("click", async e => {
  const el = e.target.closest("[data-a]"); if (!el) return;
  const a = el.dataset.a, id = el.dataset.id, val = s => (document.getElementById(s) || {}).value || "";
  const chk = s => { const c = document.getElementById(s); return c && c.checked; };
  switch (a) {
    case "home": return showHome();
    case "arbiters": return showArbiters();
    case "logout": return logout();
    case "tab": tab = el.dataset.tab; return drawT();
    case "copy": return navigator.clipboard.writeText(publicLink(id)).then(() => toast("Public link copied"), () => prompt("Copy this link:", publicLink(id)));
    case "open-t": return openTournament(id);
    case "create-t": {
      const name = val("tn").trim(); if (!name) return toast("Enter a tournament name");
      const system = val("ts"), foot = val("tp") === "foot";
      return run(async () => {
        const nid = await api.createTournament({
          name, date: val("td") || new Date().toISOString().slice(0, 10), venue: val("tv").trim(), system,
          winPts: foot ? 3 : 1, drawPts: foot ? 1 : 0.5, byeMode: val("tb"),
          rounds: system.startsWith("rr") ? 0 : Math.max(1, +val("tr") || 6), round: 0, status: "setup", ownerUid: me.uid, ownerName: profile.name || profile.email
        });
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
      const p = { name: n, rating: Math.max(0, Math.min(3000, +val("pr") || 0)), club: val("pc") };
      return run(async () => { await api.addPlayer(tid, p); if (chk("psave")) await api.savePlayerToList(me.uid, p); });
    }
    case "bulk-add": {
      const list = val("bulk").split("\n").map(l => l.trim()).filter(Boolean).map(l => {
        const x = l.split(",").map(s => s.trim());
        return { name: x[0], rating: Math.max(0, Math.min(3000, +x[1] || 0)), club: x[2] || "" };
      }).filter(p => p.name);
      if (!list.length) return toast("Nothing to add");
      return run(async () => { await api.addPlayersBulk(tid, list); if (chk("bsave")) await api.savePlayersToListBulk(me.uid, list); }, list.length + " players added");
    }
    case "add-selected": {
      const list = saved.filter(s => sel.has(s.id));
      if (!list.length) return toast("Tick the players to add");
      return run(async () => { await api.addPlayersBulk(tid, playerObjs(list)); sel.clear(); }, list.length + " players added");
    }
    case "sel-all": {
      const have = new Set(P.map(p => p.name.trim().toLowerCase())), ql = savedQ.trim().toLowerCase();
      saved.filter(s => (!ql || s.name.toLowerCase().includes(ql)) && !have.has(s.name.trim().toLowerCase())).forEach(s => sel.add(s.id));
      return drawSaved();
    }
    case "save-all": return run(() => api.savePlayersToListBulk(me.uid, playerObjs(P)), "Saved to your list");
    case "del-saved": sel.delete(id); return run(() => api.deleteSavedPlayer(me.uid, id));
    case "rm-player": return run(() => api.removePlayer(tid, id));
    case "start": return run(async () => {
      const S = settingsOf(T);
      if (isRR(T)) {
        const all = roundRobin(P, T.system === "rr-double");
        await api.saveRoundsBulk(tid, all);
        await api.updateTournament(tid, { status: "active", round: all.length, rounds: all.length });
      } else {
        await api.saveRound(tid, 1, pairRound(P, [], S, T.system));
        await api.updateTournament(tid, { status: "active", round: 1 });
      }
      tab = "round"; drawT();
    });
    case "res": {
      const rd = R.find(r => r.round === +el.dataset.round), board = +el.dataset.board, v = el.dataset.val;
      const pairings = rd.pairings.map(p => p.board === board ? { ...p, result: p.result === v ? null : v } : p);
      return run(() => api.saveRound(tid, rd.round, pairings));
    }
    case "next": return run(async () => {
      const n = R[R.length - 1].round + 1;
      await api.saveRound(tid, n, pairRound(P, R, settingsOf(T), T.system));
      await api.updateTournament(tid, { round: n });
      rsel = null;
    });
    case "repair": if (confirm("Re-pair this round? Current pairings will be replaced.")) return run(async () => {
      const last = R[R.length - 1];
      await api.saveRound(tid, last.round, pairRound(P, R.filter(r => r.round < last.round), settingsOf(T), T.system));
    }, "Round re-paired"); return;
    case "finish": if (confirm("Finish tournament?")) return run(() => api.updateTournament(tid, { status: "finished" }), "Tournament finished"); return;
  }
});

app.addEventListener("change", e => {
  const t = e.target;
  if (t.id === "ts") { const rr = t.value.startsWith("rr"); document.getElementById("rwrap").style.display = rr ? "none" : ""; document.getElementById("rrnote").style.display = rr ? "" : "none"; return; }
  if (t.id === "rsel") { rsel = +t.value; return drawT(); }
  if (t.dataset.sel) { t.checked ? sel.add(t.dataset.sel) : sel.delete(t.dataset.sel); return; }
  const f = t.dataset.edit; if (!f) return;
  const v = f === "rating" ? Math.max(0, Math.min(3000, +t.value || 0)) : t.value.trim();
  if (f === "name" && !v) return;
  run(() => api.updatePlayer(tid, t.dataset.id, { [f]: v }));
});
app.addEventListener("input", e => { if (e.target.id === "sq") { savedQ = e.target.value; drawSaved(); } });
