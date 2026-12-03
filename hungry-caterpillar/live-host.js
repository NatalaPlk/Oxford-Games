// Phone mode for the big screen: a lobby with a code and a QR, one phone = one team,
// the phone of the team whose turn it is sends its word, the big screen judges it as always.
const LIVEH = (() => {
  const L = { conn: null, code: "", key: "", players: [], started: false, status: "" };
  const $l = id => document.getElementById(id);
  const keyFor = () => (sessionStorage.getItem("hc-live-key") || (() => { const k = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2); sessionStorage.setItem("hc-live-key", k); return k; })());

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
          if (p.ok) L.conn.send({ to: p.pid, type: "approved", game: "hungry-caterpillar" });
          if (L.started) sync();   // a phone that reloads gets the picture again
        }
        else if (m.sys === "leave") L.players = L.players.filter(p => p.pid !== m.pid);
        else if (m.type === "word") return incoming(m);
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
      const d = document.createElement("div"); d.className = "lb-p" + (!p.ok ? " pending" : idx >= 6 ? " out" : "");
      const t = document.createElement("span"); t.textContent = p.name;
      const n = document.createElement("small"); n.textContent = !p.ok ? "needs your OK" : idx >= 6 ? "waiting (6 max)" : "team " + (idx + 1);
      d.append(t, n);
      if (!p.ok) { const y = document.createElement("button"); y.className = "lb-b yes"; y.textContent = "✓ Accept"; y.onclick = () => approve(p.pid); d.appendChild(y); }
      const x = document.createElement("button"); x.className = "lb-b"; x.textContent = "✕ Remove"; x.onclick = () => remove(p.pid); d.appendChild(x);
      box.appendChild(d);
    });
    if (!L.players.length) box.innerHTML = '<p class="lb-empty">Waiting for students…</p>';
    const okN = L.players.filter(p => p.ok).length, pend = L.players.length - okN;
    $l("lbStart").disabled = !okN;
    $l("lbCount").textContent = (okN ? `${Math.min(6, okN)} team${Math.min(6, okN) > 1 ? "s" : ""} ready` : "") + (pend ? `${okN ? " · " : ""}${pend} waiting for your OK` : "");
    if (L.code && !$l("lbQr").dataset.made) {
      $l("lbQr").dataset.made = "1";
      const s = document.createElement("script");
      s.src = "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js";
      s.onload = () => { $l("lbQr").innerHTML = ""; new QRCode($l("lbQr"), { text: url, width: 180, height: 180, correctLevel: QRCode.CorrectLevel.M }); };
      document.head.appendChild(s);
    }
  }
  function approve(pid) { const p = L.players.find(q => q.pid === pid); if (!p) return; p.ok = true; L.conn && L.conn.send({ to: pid, type: "approved", game: "hungry-caterpillar" }); paintLobby(); }
  function remove(pid) { L.players = L.players.filter(q => q.pid !== pid); L.conn && L.conn.send({ to: pid, type: "bye", kick: true }); paintLobby(); }
  function closeLobby() { if (L.conn && !L.started) { L.conn.close(); L.conn = null; L.code = ""; L.players = []; $l("lbQr").dataset.made = ""; } show("setup"); }

  // the teams of a phone game: the first six students who joined
  function teams() {
    return L.players.filter(p => p.ok).slice(0, 6).map((p, i) => ({ name: p.name, mon: MONSTER_ORDER[i], score: 0, pid: p.pid }));
  }
  function startFromLobby() {
    L.started = true;
    playIntro(() => { startGame(); });
  }

  // ----- during a game -----
  function sync() {
    if (!L.conn || !G) return;
    const cur = team();
    L.conn.send({
      to: "*", type: "state", phase: G.phase, letter: G.letter, turnPid: cur ? cur.pid : null,
      msg: ($("msg") && $("msg").textContent) || "", words: G.words.length, len: G.segs.length,
      teams: G.teams.map(t => ({ pid: t.pid, name: t.name, mon: t.mon, score: t.score })),
      over: G.phase === "over",
      secs: secsLeft(), run: G.phase === "play" && !busy,   // time per answer: the phones count down on their own
    });
  }
  // a phone sent its word: only the team whose turn it is, only in the play phase
  function incoming(m) {
    const from = m.from, fail = why => L.conn && L.conn.send({ to: from, type: "error", why });
    if (!G || !L.started) return fail("notstarted");
    if (G.phase !== "play" || busy) return fail("busy");
    const cur = team();
    if (!cur || cur.pid !== from) return fail("notyourturn");
    const w = String(m.word || "").toLowerCase().replace(/[^a-z]/g, "");
    if (w.length < 2 || w[0] !== G.letter) return fail("letter");
    $("word").value = w.slice(1);
    feed();
    sync();
  }
  // "Change teams": leave the phone game
  function stop() { if (L.conn) L.conn.close(); L.conn = null; L.started = false; L.players = []; L.code = ""; L.status = ""; }
  return { openLobby, closeLobby, startFromLobby, teams, sync, stop, get started() { return L.started; } };
})();
