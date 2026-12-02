/* Oxford Games live server.
 * One Durable Object per game code (4 digits). It knows nothing about the games: it only passes
 * messages between the big screen (the "host") and the phones (the "players").
 *   host   → wss://…/room/1234?role=host&key=SECRET
 *   player → wss://…/room/1234?role=player&pid=ID&name=NAME
 * Host sends {to: pid | "*", ...}            → delivered to that phone / every phone (without "to").
 *            {to: pid, kick: true, ...}      → delivered, then that phone is disconnected.
 * Phone sends {...}                          → delivered to the host as {from: pid, name, ...}.
 * The server also tells the host {sys:"players", list}, {sys:"join", pid, name}, {sys:"leave", pid}
 * and the phones {sys:"hello", pid, host}, {sys:"host", on}.
 * Sockets use the hibernation API, so an idle room costs nothing. */

const ALLOWED = [
  /^https:\/\/natalaplk\.github\.io$/,
  /^https:\/\/([a-z0-9-]+\.)?oxford-games\.pages\.dev$/,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
];
const MAX_PLAYERS = 60, MAX_MSG = 8000;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const m = url.pathname.match(/^\/room\/(\d{4})$/);
    if (!m) return new Response("Oxford Games live server", { headers: { "content-type": "text/plain" } });
    const origin = req.headers.get("Origin") || "";
    if (!ALLOWED.some(re => re.test(origin))) return new Response("Forbidden", { status: 403 });
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
  },
};

const clean = (s, n) => (s || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);
const send = (ws, obj) => { try { ws.send(typeof obj === "string" ? obj : JSON.stringify(obj)); } catch (e) {} };
const att = ws => { try { return ws.deserializeAttachment() || {}; } catch (e) { return {}; } };

export class Room {
  constructor(ctx, env) { this.ctx = ctx; }

  live(tag) { return this.ctx.getWebSockets(tag).filter(ws => !att(ws).gone); }
  players() { return this.live("player").map(ws => ({ pid: att(ws).pid, name: att(ws).name })); }
  // replace an old socket without telling anybody it left
  retire(ws) { try { ws.serializeAttachment({ ...att(ws), gone: true }); ws.close(4000, "replaced"); } catch (e) {} }

  async fetch(req) {
    const url = new URL(req.url), q = url.searchParams;
    const [client, server] = Object.values(new WebSocketPair());
    const reject = (why) => { server.accept(); send(server, { sys: why }); server.close(4001, why); return new Response(null, { status: 101, webSocket: client }); };

    if (q.get("role") === "host") {
      const key = clean(q.get("key"), 40);
      if (key.length < 8) return reject("badkey");
      for (const h of this.live("host")) {
        if (att(h).key !== key) return reject("taken");   // another teacher is using this code
        this.retire(h);                                   // the same teacher reloaded the page
      }
      this.ctx.acceptWebSocket(server, ["host"]);
      server.serializeAttachment({ role: "host", key });
      send(server, { sys: "players", list: this.players() });
      for (const p of this.live("player")) send(p, { sys: "host", on: true });
      return new Response(null, { status: 101, webSocket: client });
    }

    const pid = clean(q.get("pid"), 24).replace(/[^a-zA-Z0-9]/g, "") || crypto.randomUUID().slice(0, 8);
    const name = clean(q.get("name"), 20) || "Player";
    for (const old of this.live("p:" + pid)) this.retire(old);
    if (this.live("player").length >= MAX_PLAYERS) return reject("full");
    this.ctx.acceptWebSocket(server, ["player", "p:" + pid]);
    server.serializeAttachment({ role: "player", pid, name });
    const hosts = this.live("host");
    send(server, { sys: "hello", pid, host: hosts.length > 0 });
    for (const h of hosts) send(h, { sys: "join", pid, name });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    const a = att(ws);
    if (a.gone || typeof raw !== "string" || raw.length > MAX_MSG) return;
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m !== "object" || Array.isArray(m)) return;
    if (a.role === "host") {
      const to = m.to, kick = m.kick === true; delete m.to; delete m.kick;
      const targets = to === "*" ? this.live("player") : typeof to === "string" ? this.live("p:" + to) : [];
      const out = JSON.stringify(m);
      for (const t of targets) { send(t, out); if (kick) { try { t.serializeAttachment({ ...att(t), gone: true }); t.close(4002, "kicked"); } catch (e) {} } }
      if (kick) for (const h of this.live("host")) for (const t of targets) send(h, { sys: "leave", pid: att(t).pid });
    } else if (a.role === "player") {
      m.from = a.pid; m.name = a.name; delete m.sys;
      for (const h of this.live("host")) send(h, m);
    }
  }

  async webSocketClose(ws, code) {
    const a = att(ws);
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, "bye"); } catch (e) {}
    if (a.gone) return;
    try { ws.serializeAttachment({ ...a, gone: true }); } catch (e) {}
    if (a.role === "player") for (const h of this.live("host")) send(h, { sys: "leave", pid: a.pid });
    if (a.role === "host" && !this.live("host").length) for (const p of this.live("player")) send(p, { sys: "host", on: false });
  }

  async webSocketError(ws) { await this.webSocketClose(ws, 1011); }
}
