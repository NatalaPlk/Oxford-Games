// Live (phones) client, used by the big screen (host) and by the phone page (player).
// liveConnect({ code, role: "host", key } | { code, role: "player", pid, name },
//             { onMsg(m), onStatus(s) }) → { send(obj), close() }
// onStatus: "open" | "offline" | "nosetup" | "full" | "taken" | "badkey" | "replaced" | "kicked"
(function () {
  function serverBase() {
    if (location.hostname === "localhost" || location.hostname === "127.0.0.1") return "ws://localhost:8787";
    return (window.LIVE_SERVER || "").replace(/\/$/, "");
  }
  window.liveConnect = function (o, h) {
    const base = serverBase();
    let ws = null, stopped = false, tries = 0, timer = null;
    const stop = s => { stopped = true; clearTimeout(timer); h.onStatus && h.onStatus(s); };
    if (!base) { setTimeout(() => stop("nosetup"), 0); return { send() {}, close() {} }; }
    const qs = o.role === "host"
      ? new URLSearchParams({ role: "host", key: o.key })
      : new URLSearchParams({ role: "player", pid: o.pid || "", name: o.name || "" });
    const connect = () => {
      if (stopped) return;
      ws = new WebSocket(`${base}/room/${o.code}?${qs}`);
      ws.onopen = () => { tries = 0; h.onStatus && h.onStatus("open"); };
      ws.onmessage = e => {
        let m; try { m = JSON.parse(e.data); } catch (_) { return; }
        if (m.sys === "full" || m.sys === "taken" || m.sys === "badkey") { stopped = true; h.onStatus && h.onStatus(m.sys); return; }
        h.onMsg && h.onMsg(m);
      };
      ws.onclose = e => {
        if (e.code === 4000) return stop("replaced");
        if (e.code === 4002) return stop("kicked");
        if (e.code === 4001) return;            // rejected: the reason came in a message
        if (stopped) return;
        h.onStatus && h.onStatus("offline");
        timer = setTimeout(connect, Math.min(15000, 800 * 2 ** tries++));
      };
    };
    connect();
    return {
      send(obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); },
      close() { stopped = true; clearTimeout(timer); try { ws && ws.close(1000); } catch (_) {} },
    };
  };
  window.liveServerReady = () => !!serverBase();
  window.liveJoinUrl = code => new URL("../join/?code=" + code, location.href).href;
})();
