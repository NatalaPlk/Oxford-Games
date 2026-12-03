// Phone mode for the big screen: a lobby with a code and a QR, one phone = one team (4 max).
// The phone of the team whose turn it is presses Go, taps the letters and sends its words;
// the big screen judges every word as always (the teacher can still accept a word or press Next team).
const LIVEH = (() => {
  const MAX = 4, GAME = "word-express";
  const L = { conn: null, code: "", key: "", players: [], started: false, status: "" };
  const $l = id => document.getElementById(id);
  const keyFor = () => (sessionStorage.getItem("we-live-key") || (() => { const k = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2); sessionStorage.setItem("we-live-key", k); return k; })());

  // ----- lobby -----
  function openLobby() {
    show("lobby");
    if (!L.conn) {
      L.code = String(1000 + Math.floor(Math.random() * 9000));
      L.key = keyFor();
      L.players = [];
      connect();
    }
    paintLobby();
  }
  function connect() {
    if (!liveServerReady()) { L.status = "nosetup"; paintLobby(); return; }
    L.conn = liveConnect({ code: L.code, role: "host", key: L.key }, {
      onStatus: s => { L.status = s; if (s === "taken") { L.code = ""; L.conn = null; } paintLobby(); },
      onMsg: m => {
        if (m.sys === "players") L.players = m.list.map(p => ({ pid: p.pid, name: p.name, ok: !!(L.players.find(q => q.pid === p.pid) || {}).ok }));
        else if (m.sys === "join") {
          let p = L.players.find(q => q.pid === m.pid);
          if (!p) L.players.push(p = { pid: m.pid, name: m.name, ok: false }); else p.name = m.name;   // new names wait for the teacher's OK
          if (p.ok) L.conn.send({ to: p.pid, type: "approved", game: GAME });
          if (L.started) sync();   // a phone that reloads gets the picture again
        }
        else if (m.sys === "leave") L.players = L.players.filter(p => p.pid !== m.pid);
        else if (m.type === "word") return incoming(m);
        else if (m.type === "go") return goFrom(m);
        paintLobby();
      },
    });
  }
  function paintLobby() {
    const box = $l("lbPlayers"); if (!box) return;
    $l("lbCode").textContent = L.code || "----";
    const url = liveJoinUrl(L.code || "0000");
    $l("lbUrl").textContent = url.replace(/^https?:\/\//, "");
    $l("lbUrl").href = url;
    const msgs = {
      nosetup: "Phone mode is not set up yet (live-server not deployed). See shared/live-config.js.",
      offline: "Connection lost. Trying again…", open: "", taken: "This code is already used by another teacher.",
      full: "The room is full.", badkey: "Could not open the room.", replaced: "This room was opened in another window.",
    };
    $l("lbStatus").textContent = msgs[L.status] ?? "";
    box.innerHTML = "";
    let k = 0;
    L.players.forEach(p => {
      const idx = p.ok ? k++ : -1;
      const d = document.createElement("div"); d.className = "lb-p" + (!p.ok ? " pending" : idx >= MAX ? " out" : "");
      const t = document.createElement("span"); t.textContent = p.name;
      const n = document.createElement("small"); n.textContent = !p.ok ? "needs your OK" : idx >= MAX ? `waiting (${MAX} max)` : "team " + (idx + 1);
      d.append(t, n);
      if (!p.ok) { const y = document.createElement("button"); y.className = "lb-b yes"; y.textContent = "✓ Accept"; y.onclick = () => approve(p.pid); d.appendChild(y); }
      const x = document.createElement("button"); x.className = "lb-b"; x.textContent = "✕ Remove"; x.onclick = () => remove(p.pid); d.appendChild(x);
      box.appendChild(d);
    });
    if (!L.players.length) box.innerHTML = '<p class="lb-empty">Waiting for students…</p>';
    const okN = L.players.filter(p => p.ok).length, pend = L.players.length - okN, n = Math.min(MAX, okN);
    $l("lbStart").disabled = !okN;
    $l("lbCount").textContent = (okN ? `${n} team${n > 1 ? "s" : ""} ready` : "") + (pend ? `${okN ? " · " : ""}${pend} waiting for your OK` : "");
    if (L.code && !$l("lbQr").dataset.made) {
      $l("lbQr").dataset.made = "1";
      const s = document.createElement("script");
      s.src = "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js";
      s.onload = () => { $l("lbQr").innerHTML = ""; new QRCode($l("lbQr"), { text: url, width: 180, height: 180, correctLevel: QRCode.CorrectLevel.M }); };
      document.head.appendChild(s);
    }
  }
  function approve(pid) { const p = L.players.find(q => q.pid === pid); if (!p) return; p.ok = true; L.conn && L.conn.send({ to: pid, type: "approved", game: GAME }); paintLobby(); }
  function remove(pid) { L.players = L.players.filter(q => q.pid !== pid); L.conn && L.conn.send({ to: pid, type: "bye", kick: true }); paintLobby(); }
  function closeLobby() { if (L.conn && !L.started) { L.conn.close(); L.conn = null; L.code = ""; L.players = []; $l("lbQr").dataset.made = ""; } show("setup"); }

  // the teams of a phone game: the first four students the teacher accepted
  function teams() {
    return L.players.filter(p => p.ok).slice(0, MAX).map((p, i) => ({ name: p.name, mon: MONSTER_ORDER[i], score: 0, pid: p.pid }));
  }
  function startFromLobby() {
    L.started = true;
    playIntro(() => { startGame(); });
  }

  // ----- during a game -----
  // many things change at once (a word, the message, the score): send one picture a moment later
  let queued = false;
  function sync() {
    if (!L.conn || !L.started || !G || queued) return;
    queued = true;
    setTimeout(() => { queued = false; send(); }, 30);
  }
  function send() {
    if (!L.conn || !G) return;
    const cur = team(), play = G.phase === "play";
    L.conn.send({
      to: "*", type: "state", game: GAME, phase: G.phase, turnPid: cur ? cur.pid : null,
      tiles: play ? G.tiles : [], found: G.found.map(f => f.w),
      msg: ($("msg") && G.phase === "play" && $("msg").textContent) || "",
      teams: G.teams.map(t => ({ pid: t.pid, name: t.name, mon: t.mon, score: t.score })),
      goal: cfg.goal, over: G.phase === "over",
      secs: play && timerId ? Math.max(0, (endsAt - Date.now()) / 1000) : 0, run: play && !!timerId,
    });
  }
  const turnOf = from => { const cur = team(); return cur && cur.pid === from; };
  // the phone of the team whose turn it is pressed Go
  function goFrom(m) {
    const fail = why => L.conn && L.conn.send({ to: m.from, type: "error", why });
    if (!G || !L.started || $("game").classList.contains("hidden")) return fail("notstarted");
    if (!turnOf(m.from)) return fail("notyourturn");
    if (G.phase !== "ready") return fail("busy");
    go();
  }
  // a phone sent a word: only the team whose turn it is, only while its clock runs, only with the letters on the screen
  function incoming(m) {
    const from = m.from, fail = why => L.conn && L.conn.send({ to: from, type: "error", why });
    if (!G || !L.started) return fail("notstarted");
    if (!turnOf(from)) return fail("notyourturn");
    if (G.phase !== "play") return fail("busy");
    const w = String(m.word || "").toLowerCase().replace(/[^a-z]/g, "");
    const pick = [];
    for (const ch of w) {
      const i = G.tiles.findIndex((c, k) => c === ch && !pick.includes(k));
      if (i === -1) return fail("letters");
      pick.push(i);
    }
    if (!pick.length) return fail("letters");
    G.pick = pick; renderLetters(); renderWord();
    addWord();
    sync();
  }
  // "Change teams": leave the phone game
  function stop() { if (L.conn) L.conn.close(); L.conn = null; L.started = false; L.players = []; L.code = ""; L.status = ""; const q = $l("lbQr"); if (q) { q.dataset.made = ""; q.innerHTML = ""; } }
  return { openLobby, closeLobby, startFromLobby, teams, sync, stop, get started() { return L.started; } };
})();
